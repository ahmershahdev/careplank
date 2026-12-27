package dev.ahmershah.careplank;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, manifest = Config.NONE)
public class MainActivityTest {
    private static final String HOME = "http://127.0.0.1:4310/";
    private ActivityController<MainActivity> controller;
    private MainActivity activity;
    private WebView web;
    private WebChromeClient chrome;
    private WebViewClient navigation;

    @Before public void open() {
        controller = Robolectric.buildActivity(MainActivity.class).setup();
        activity = controller.get();
        ViewGroup root = activity.findViewById(android.R.id.content);
        web = (WebView) ((ViewGroup) root.getChildAt(0)).getChildAt(0);
        chrome = web.getWebChromeClient();
        navigation = web.getWebViewClient();
    }

    @After public void close() {
        if (controller == null) return;
        controller.pause().stop().destroy();
    }

    private static WebResourceRequest request(String url, boolean main, boolean gesture) {
        return new WebResourceRequest() {
            public Uri getUrl() { return url == null ? null : Uri.parse(url); }
            public boolean isForMainFrame() { return main; }
            public boolean hasGesture() { return gesture; }
            public boolean isRedirect() { return false; }
            public String getMethod() { return "GET"; }
            public Map<String,String> getRequestHeaders() { return Collections.emptyMap(); }
        };
    }

    @Test public void workspaceRestrictsNavigationAndClearsOfflineState() {
        assertTrue((activity.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0);
        assertFalse(web.getSettings().getAllowFileAccess());
        assertFalse(web.getSettings().getAllowContentAccess());
        assertFalse(navigation.shouldOverrideUrlLoading(web, request(HOME, true, true)));
        for (String url : new String[]{"http://localhost:4310", "http://127.0.0.1:90",
                "http://demo@127.0.0.1:4310", "file:///example", "https://example.invalid"}) {
            assertTrue(navigation.shouldOverrideUrlLoading(web, request(url, true, false)));
        }
        assertTrue(navigation.shouldOverrideUrlLoading(web, request("https://example.invalid", false, true)));
        assertNull(shadowOf(activity).getNextStartedActivity());
        for (String url : new String[]{"https://example.invalid", "mailto:user@example.invalid"}) {
            assertTrue(navigation.shouldOverrideUrlLoading(web, request(url, true, true)));
            assertEquals(Uri.parse(url), shadowOf(activity).getNextStartedActivity().getData());
        }
        assertTrue(navigation.shouldOverrideUrlLoading(web, request("file:///example", true, true)));
        assertNull(shadowOf(activity).getNextStartedActivity());
        ViewGroup offline = (ViewGroup) ((ViewGroup) web.getParent()).getChildAt(1);
        navigation.onReceivedError(web, request(HOME, false, false), null);
        assertEquals(View.GONE, offline.getVisibility());
        navigation.onReceivedError(web, request(HOME, true, false), null);
        navigation.onPageFinished(web, HOME);
        assertEquals(View.VISIBLE, offline.getVisibility());
        assertEquals(View.INVISIBLE, web.getVisibility());
        offline.getChildAt(1).performClick();
        assertEquals(View.INVISIBLE, web.getVisibility());
        navigation.onPageStarted(web, HOME, null);
        navigation.onPageFinished(web, HOME);
        assertEquals(View.VISIBLE, web.getVisibility());
        assertEquals(View.GONE, offline.getVisibility());
    }

    private static class Media extends PermissionRequest {
        final String origin;
        final String[] resources;
        Boolean result;
        Media(String origin, String... resources) { this.origin = origin; this.resources = resources; }
        public Uri getOrigin() { return Uri.parse(origin); }
        public String[] getResources() { return resources; }
        public void grant(String[] selected) { assertArrayEquals(resources, selected); result = true; }
        public void deny() { result = false; }
    }

    @Test public void mediaRequiresLocalOriginSupportedResourcesAndDeviceGrants() {
        String camera = PermissionRequest.RESOURCE_VIDEO_CAPTURE;
        String audio = PermissionRequest.RESOURCE_AUDIO_CAPTURE;
        for (Media invalid : new Media[]{new Media("https://example.invalid", camera), new Media(HOME, "unknown")}) {
            chrome.onPermissionRequest(invalid);
            assertEquals(Boolean.FALSE, invalid.result);
        }
        Media first = new Media(HOME, camera, audio);
        chrome.onPermissionRequest(first);
        Media duplicate = new Media(HOME, camera);
        chrome.onPermissionRequest(duplicate);
        assertEquals(Boolean.FALSE, duplicate.result);
        chrome.onPermissionRequestCanceled(duplicate);
        activity.onRequestPermissionsResult(42, new String[0], new int[0]);
        assertNull(first.result);
        activity.onRequestPermissionsResult(2, new String[0], new int[0]);
        assertEquals(Boolean.FALSE, first.result);
    }

    @Test public void denyingTheCameraKeepsTheConsultationVisible() {
        String room = HOME + "app/consultation/visit-1";
        web.loadUrl(room);
        navigation.onPageFinished(web, room);
        Media request = new Media(HOME, PermissionRequest.RESOURCE_VIDEO_CAPTURE);
        chrome.onPermissionRequest(request);
        controller.pause();
        activity.onRequestPermissionsResult(2, new String[]{Manifest.permission.CAMERA},
                new int[]{android.content.pm.PackageManager.PERMISSION_DENIED});
        controller.resume();
        assertEquals(Boolean.FALSE, request.result);
        assertEquals(room, web.getUrl());
        assertEquals(View.VISIBLE, web.getVisibility());
    }

    @Test public void cancelledPermissionDoesNotReceiveALaterGrant() {
        String camera = PermissionRequest.RESOURCE_VIDEO_CAPTURE;
        String audio = PermissionRequest.RESOURCE_AUDIO_CAPTURE;
        Media cancelled = new Media(HOME, audio);
        chrome.onPermissionRequest(cancelled);
        chrome.onPermissionRequestCanceled(cancelled);
        activity.onRequestPermissionsResult(2, new String[0], new int[0]);
        assertNull(cancelled.result);
        shadowOf(activity.getApplication()).grantPermissions(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO);
        Media allowed = new Media(HOME, camera, audio);
        chrome.onPermissionRequest(allowed);
        assertEquals(Boolean.TRUE, allowed.result);
    }

    @Test public void lockAndBackNavigationRespectLifecycle() {
        activity.onActivityResult(1, Activity.RESULT_OK, null);
        assertEquals(View.VISIBLE, web.getVisibility());
        controller.pause().resume();
        shadowOf(web).setCanGoBack(true);
        activity.onBackPressed();
        assertFalse(activity.isFinishing());
        shadowOf(web).setCanGoBack(false);
        activity.onBackPressed();
        activity.onActivityResult(1, Activity.RESULT_CANCELED, null);
        assertTrue(activity.isFinishing());
    }

    @Test public void downloadOnlyOffersApprovedLocalPaths() {
        android.webkit.DownloadListener downloads = shadowOf(web).getDownloadListener();
        for (String url : new String[]{"https://example.invalid/file", HOME + "login"}) {
            downloads.onDownloadStart(url, "", "", "text/plain", 30);
            assertNull(shadowOf(activity).getNextStartedActivity());
        }
        for (String path : new String[]{"app/attachment/1", "app/export/1", "app/export-account"}) {
            downloads.onDownloadStart(HOME + path, "", "", "text/plain", 30);
            assertEquals(Intent.ACTION_CREATE_DOCUMENT, shadowOf(activity).getNextStartedActivity().getAction());
            activity.onActivityResult(4, Activity.RESULT_CANCELED, null);
        }
        activity.onActivityResult(4, Activity.RESULT_OK, null);
        activity.onActivityResult(4, Activity.RESULT_OK, new Intent());
        Intent selection = new Intent().setData(Uri.parse("content://example/record"));
        activity.onActivityResult(4, Activity.RESULT_OK, selection);
        downloads.onDownloadStart(HOME + "app/export-account", "", "", "text/plain", 30);
        activity.onActivityResult(4, Activity.RESULT_OK, selection);
    }

    @Test public void chooserReturnsOnlyCompletedSelections() {
        AtomicReference<Uri[]> chosen = new AtomicReference<>();
        web.loadUrl("https://example.invalid");
        assertFalse(chrome.onShowFileChooser(web, chosen::set, null));
        web.loadUrl(HOME);
        Uri source = Uri.parse("content://example/document");
        for (Intent data : new Intent[]{null, new Intent(), new Intent().setData(source)}) {
            assertTrue(chrome.onShowFileChooser(web, chosen::set, null));
            assertFalse(chrome.onShowFileChooser(web, chosen::set, null));
            activity.onActivityResult(3, Activity.RESULT_OK, data);
            if (data == null || data.getData() == null) assertNull(chosen.get());
            else assertArrayEquals(new Uri[]{source}, chosen.get());
        }
        chrome.onShowFileChooser(web, chosen::set, null);
        activity.onActivityResult(3, Activity.RESULT_CANCELED, null);
        assertNull(chosen.get());
        activity.onActivityResult(3, Activity.RESULT_OK, new Intent().setData(source));
        assertNull(chosen.get());
    }

    private static java.net.HttpURLConnection response(int status, int length, byte... bytes)
            throws java.io.IOException {
        return new java.net.HttpURLConnection(new java.net.URL(HOME)) {
            public int getResponseCode() { return status; }
            public int getContentLength() { return length; }
            public java.io.InputStream getInputStream() { return new java.io.ByteArrayInputStream(bytes); }
            public boolean usingProxy() { return false; }
            public void connect() {}
            public void disconnect() {}
        };
    }

    @Test public void documentsAreValidatedBeforeOpeningTheDestination() throws Exception {
        for (java.net.HttpURLConnection invalid : new java.net.HttpURLConnection[] {
                response(403, 0), response(200, -1), response(200, 2097153),
                response(200, 1), response(200, 0, (byte) 1) }) {
            assertThrows(java.io.IOException.class, () -> MainActivity.readDocument(invalid));
        }
        byte[] bytes = MainActivity.readDocument(response(200, 1, (byte) 42));
        assertThrows(java.io.IOException.class, () -> MainActivity.writeDocument(null, bytes));
        java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
        MainActivity.writeDocument(output, bytes);
        assertArrayEquals(new byte[]{42}, output.toByteArray());
    }

    @Test public void pendingCallbacksAreReleasedDuringShutdown() {
        web.loadUrl(HOME);
        Media request = new Media(HOME, PermissionRequest.RESOURCE_VIDEO_CAPTURE);
        chrome.onPermissionRequest(request);
        AtomicReference<Uri[]> result = new AtomicReference<>(new Uri[0]);
        assertTrue(chrome.onShowFileChooser(web, result::set, null));
        controller.pause().stop().destroy();
        controller = null;
        assertNull(result.get());
        assertEquals(Boolean.FALSE, request.result);
    }

    @Test public void resumeRechecksPrivatePagesAndPreservesPublicForms() {
        web.loadUrl(HOME + "login");
        controller.pause();
        assertEquals(View.INVISIBLE, web.getVisibility());
        navigation.onPageFinished(web, HOME + "login");
        assertEquals(View.INVISIBLE, web.getVisibility());
        controller.resume();
        assertEquals(View.VISIBLE, web.getVisibility());
        String records = HOME + "app/records";
        web.loadUrl(records);
        controller.pause().resume();
        assertEquals(records, web.getUrl());
        assertEquals(View.INVISIBLE, web.getVisibility());
        navigation.onPageFinished(web, HOME + "login");
        assertEquals(View.VISIBLE, web.getVisibility());
    }

    @Test public void windowInsetsAndLongResume() {
        android.view.WindowInsets insets = new android.view.WindowInsets(new android.graphics.Rect(1,2,3,4));
        assertSame(insets, MainActivity.applyInsets(web, insets, 28));
        assertEquals(2, web.getPaddingTop());
        assertSame(insets, MainActivity.applyInsets(web, insets, 35));
        assertFalse(navigation.shouldOverrideUrlLoading(web, request(HOME, false, false)));
        assertTrue(navigation.shouldOverrideUrlLoading(web, request(null, false, false)));
        assertFalse(activity.promptIfSecure(null));
        controller.pause();
        org.robolectric.shadows.ShadowSystemClock.advanceBy(java.time.Duration.ofSeconds(65));
        controller.resume();
        assertFalse(activity.isFinishing());
    }

    @org.robolectric.annotation.Implements(android.app.KeyguardManager.class)
    public static class DeviceLock {
        static boolean available;
        @org.robolectric.annotation.Implementation
        protected boolean isDeviceSecure() { return true; }
        @org.robolectric.annotation.Implementation
        protected Intent createConfirmDeviceCredentialIntent(CharSequence title, CharSequence description) {
            return available ? new Intent("test.confirm") : null;
        }
    }

    @Test @Config(shadows = DeviceLock.class)
    public void secureDeviceFailsClosedWithoutAPrompt() {
        assertTrue(activity.isFinishing());
    }

    @Test @Config(shadows = DeviceLock.class)
    public void securePromptHidesWorkspaceUntilConfirmation() {
        DeviceLock.available = true;
        try (ActivityController<MainActivity> other = Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity locked = other.get();
            ViewGroup root = locked.findViewById(android.R.id.content);
            WebView hidden = (WebView) ((ViewGroup) root.getChildAt(0)).getChildAt(0);
            assertEquals(View.INVISIBLE, hidden.getVisibility());
            other.pause().resume();
            hidden.getWebViewClient().onPageFinished(hidden, HOME);
            assertEquals(View.INVISIBLE, hidden.getVisibility());
            locked.onActivityResult(1, Activity.RESULT_OK, null);
            assertEquals(View.VISIBLE, hidden.getVisibility());
            assertEquals(HOME, hidden.getUrl());
            hidden.loadUrl(HOME + "app/overview");
            other.pause();
            org.robolectric.shadows.ShadowSystemClock.advanceBy(java.time.Duration.ofSeconds(65));
            other.resume();
            assertEquals(View.INVISIBLE, hidden.getVisibility());
            locked.onActivityResult(1, Activity.RESULT_CANCELED, null);
            assertTrue(locked.isFinishing());
        } finally {
            DeviceLock.available = false;
        }
    }
}
