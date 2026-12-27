package dev.ahmershah.careplank;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

public final class RecoveryTest extends Instrumentation {
    private WebView web;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    private WebView findWeb(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView child = findWeb(group.getChildAt(i));
                if (child != null) return child;
            }
        }
        return null;
    }

    private void awaitPage(String condition, String action, String phase) throws InterruptedException {
        long deadline = SystemClock.elapsedRealtime() + 45000;
        while (SystemClock.elapsedRealtime() < deadline) {
            ArrayBlockingQueue<String> result = new ArrayBlockingQueue<>(1);
            runOnMainSync(() -> {
                if (!web.isShown() || !web.hasWindowFocus() || web.getProgress() < 100) {
                    result.offer("false");
                    return;
                }
                web.evaluateJavascript("(() => { if (document.readyState !== 'complete' || !(" + condition + ")) return false; "
                        + action + "; return true; })()", result::offer);
            });
            if ("true".equals(result.poll(3, TimeUnit.SECONDS))) {
                waitForIdleSync();
                Bundle report = new Bundle();
                report.putString("phase", phase);
                sendStatus(1, report);
                return;
            }
            SystemClock.sleep(250);
        }
        throw new AssertionError("Timed out waiting for " + phase);
    }

    private boolean clickDeny(AccessibilityNodeInfo node) {
        String id = node.getViewIdResourceName();
        if (id != null && id.endsWith(":id/permission_deny_button")) {
            return node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null && clickDeny(child)) return true;
        }
        return false;
    }

    private void denyCamera() {
        UiAutomation automation = getUiAutomation();
        AccessibilityServiceInfo info = automation.getServiceInfo();
        info.flags |= AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
        automation.setServiceInfo(info);
        long deadline = SystemClock.elapsedRealtime() + 20000;
        String owner = "none";
        while (SystemClock.elapsedRealtime() < deadline) {
            AccessibilityNodeInfo root = automation.getRootInActiveWindow();
            if (root != null && root.getPackageName() != null) {
                owner = root.getPackageName().toString();
                if (owner.endsWith(".permissioncontroller") && clickDeny(root)) return;
            }
            SystemClock.sleep(250);
        }
        throw new AssertionError("Camera permission dialog did not appear, active package " + owner);
    }

    @Override public void onStart() {
        Intent intent = new Intent(getTargetContext(), MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Activity activity = startActivitySync(intent);
        runOnMainSync(() -> web = findWeb(activity.getWindow().getDecorView()));
        try {
            awaitPage("document.querySelector('a.explore')", "document.querySelector('a.explore').click()", "home");
            String patient = "document.querySelector('input[name=id][value=patient]')";
            awaitPage(patient, patient + ".form.querySelector('button').click()", "demo");
            awaitPage("location.pathname === '/app/overview' && navigator.serviceWorker.controller "
                    + "&& document.fonts.status === 'loaded' && performance.now() > 3000 "
                    + "&& document.body.innerText.includes('Hello, Alex')",
                    "window.beforePause = true", "signed-in");
            awaitPage("location.pathname === '/app/overview' && !window.beforePause "
                    + "&& document.querySelector('form[action=\"/action/logout\"]') "
                    + "&& !document.cookie.split('; ').some(value => value.startsWith('careplank='))",
                    "", "revalidated");
            awaitPage("document.title === 'Offline | Careplank' && !document.body.innerText.includes('Alex')",
                    "", "offline");
            awaitPage("location.pathname === '/app/overview' && document.body.innerText.includes('Hello, Alex')",
                    "location.href = '/app/consultation/visit-1'", "restored");
            awaitPage("document.querySelector('#camera-toggle')",
                    "document.querySelector('#camera-toggle').click()", "camera-request");
            denyCamera();
            awaitPage("document.querySelector('#media-status')?.textContent.includes('Camera unavailable') "
                    + "&& document.querySelector('#local-video').hidden && !document.querySelector('#camera-toggle').disabled",
                    "location.href = '/app/notifications'", "camera-denied");
            awaitPage("location.pathname === '/app/notifications' "
                    + "&& document.body.innerText.includes('You have a new care message.') "
                    + "&& !document.body.innerText.includes('Synthetic reconnect message')",
                    "location.href = '/app/messages?with=clinician'", "private-preview");
            awaitPage("document.querySelector('.message-stream')?.innerText.includes('Synthetic reconnect message')",
                    "", "received");
            awaitPage("document.title === 'Offline | Careplank' "
                    + "&& !document.body.innerText.includes('Synthetic reconnect message')", "", "revoked-offline");
            awaitPage("location.pathname === '/login' && document.querySelector('#account-password')",
                    "", "signed-out");
            finish(Activity.RESULT_OK, new Bundle());
        } catch (AssertionError error) {
            Bundle report = new Bundle();
            report.putString("failure", error.getMessage());
            finish(Activity.RESULT_CANCELED, report);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            finish(Activity.RESULT_CANCELED, new Bundle());
        }
    }
}
