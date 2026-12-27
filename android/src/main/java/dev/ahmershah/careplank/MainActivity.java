package dev.ahmershah.careplank;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;

/** Local companion. The shared backend remains the authoritative security boundary. */
public final class MainActivity extends Activity {
    private static final String ORIGIN = "http://127.0.0.1:4310";
    private static final int LOCK = 1, MEDIA = 2, CHOOSE = 3, SAVE = 4;
    private WebView web;
    private LinearLayout unavailable;
    private PermissionRequest mediaRequest;
    private boolean pausedForPermission;
    private ValueCallback<Uri[]> fileCallback;
    private String downloadUrl;
    private long backgroundTime = -1;
    private boolean checkingLock, failed;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        FrameLayout frame = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(238,244,249));
        frame.addView(web, new FrameLayout.LayoutParams(-1,-1));
        unavailable = new LinearLayout(this);
        unavailable.setOrientation(LinearLayout.VERTICAL);
        unavailable.setGravity(Gravity.CENTER);
        unavailable.setPadding(32,32,32,32);
        unavailable.setBackgroundColor(Color.rgb(238,244,249));
        TextView message = new TextView(this);
        message.setText("Careplank is offline. Connect the local server, then try again.");
        message.setGravity(Gravity.CENTER);message.setTextSize(17);message.setTextColor(Color.rgb(20,43,69));
        unavailable.addView(message);
        Button retry = new Button(this);retry.setText("Reconnect");retry.setOnClickListener(v -> web.loadUrl(ORIGIN+"/"));unavailable.addView(retry);
        unavailable.setVisibility(View.GONE);frame.addView(unavailable,new FrameLayout.LayoutParams(-1,-1));
        setContentView(frame);
        frame.setOnApplyWindowInsetsListener((layout, insets) ->
                applyInsets(layout, insets, Build.VERSION.SDK_INT));
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setSupportMultipleWindows(false);
        settings.setSaveFormData(false);settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request){
                Uri uri=request.getUrl();if(isLocal(uri))return false;
                if(request.isForMainFrame()&&request.hasGesture()&&("https".equals(uri.getScheme())||"mailto".equals(uri.getScheme()))){try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(Exception ignored){}}
                return true;
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){failed=false;unavailable.setVisibility(View.GONE);}
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
                if (req.isForMainFrame()) {
                    failed = true;
                    web.setVisibility(View.INVISIBLE);
                    unavailable.setVisibility(View.VISIBLE);
                }
            }
            @Override public void onPageFinished(WebView view,String url){if(!failed){unavailable.setVisibility(View.GONE);if(backgroundTime<0&&!checkingLock)web.setVisibility(View.VISIBLE);}}
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest request){
                if(!isLocal(Uri.parse(request.getOrigin().toString()))||mediaRequest!=null){request.deny();return;}
                for(String resource:request.getResources())if(!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)&&!PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)){request.deny();return;}
                mediaRequest=request;
                ArrayList<String> missing=new ArrayList<>();
                for(String resource:request.getResources()){String permission=PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)?Manifest.permission.CAMERA:Manifest.permission.RECORD_AUDIO;if(checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED)missing.add(permission);}
                if(missing.isEmpty()){grantMedia();return;}
                requestPermissions(missing.toArray(new String[0]),MEDIA);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request){if(mediaRequest==request)mediaRequest=null;}
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(!isLocal(Uri.parse(view.getUrl()))||fileCallback!=null)return false;
                fileCallback=callback;Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);intent.setType("*/*");intent.addCategory(Intent.CATEGORY_OPENABLE);intent.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/pdf","image/png","image/jpeg","text/plain"});
                try{startActivityForResult(intent,CHOOSE);return true;}catch(Exception e){fileCallback=null;callback.onReceiveValue(null);return true;}
            }
        });
        web.setDownloadListener((url,userAgent,disposition,mime,length)->{
            Uri uri = Uri.parse(url);
            String path = java.util.Objects.toString(uri.getPath(), "");
            if (!isLocal(uri) || !(path.startsWith("/app/attachment/") ||
                    path.startsWith("/app/export/") || path.equals("/app/export-account"))) return;
            downloadUrl=url;Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT);save.setType("application/octet-stream");save.addCategory(Intent.CATEGORY_OPENABLE);save.putExtra(Intent.EXTRA_TITLE,android.webkit.URLUtil.guessFileName(url,disposition,mime));startActivityForResult(save,SAVE);
        });
        if(!checkDeviceLock())web.loadUrl(ORIGIN+"/");
    }
    static WindowInsets applyInsets(View layout, WindowInsets insets, int api) {
        if (api >= 30) {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
            layout.setPadding(bars.left, bars.top, bars.right, bars.bottom);
        } else {
            layout.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
        }
        return insets;
    }

    private boolean isLocal(Uri uri){return uri!=null&&"http".equals(uri.getScheme())&&"127.0.0.1".equals(uri.getHost())&&uri.getPort()==4310&&uri.getUserInfo()==null;}
    private boolean checkDeviceLock(){
        return promptIfSecure((KeyguardManager) getSystemService(KEYGUARD_SERVICE));
    }

    boolean promptIfSecure(KeyguardManager keyguard) {
        if(keyguard!=null&&keyguard.isDeviceSecure()){
            Intent intent=keyguard.createConfirmDeviceCredentialIntent("Unlock Careplank","Confirm your device credentials to open the workspace.");
            if (intent == null) { finish(); return true; }
            checkingLock=true;web.setVisibility(View.INVISIBLE);startActivityForResult(intent,LOCK);return true;
        }
        return false;
    }
    private void grantMedia(){if(mediaRequest==null)return;boolean permitted=true;for(String resource:mediaRequest.getResources()){String permission=PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)?Manifest.permission.CAMERA:Manifest.permission.RECORD_AUDIO;if(checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED)permitted=false;}if(permitted)mediaRequest.grant(mediaRequest.getResources());else mediaRequest.deny();mediaRequest=null;}
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){super.onRequestPermissionsResult(request,permissions,results);if(request==MEDIA)grantMedia();}
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==LOCK){checkingLock=false;if(result==RESULT_OK){refreshWorkspace();}else finish();}
        else if(request==CHOOSE&&fileCallback!=null){fileCallback.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);fileCallback=null;}
        else if (request == SAVE) {
            String url = downloadUrl;
            downloadUrl = null;
            if (result == RESULT_OK && data != null && data.getData() != null && url != null) {
                saveFile(url, data.getData());
            }
        }
    }

    static byte[] readDocument(HttpURLConnection connection) throws IOException {
        if (connection.getResponseCode() != 200) throw new IOException("Unauthorized download");
        int length = connection.getContentLength();
        if (length < 0 || length > 2 * 1024 * 1024) throw new IOException("Invalid file size");
        byte[] document = new byte[length];
        try (java.io.DataInputStream input = new java.io.DataInputStream(connection.getInputStream())) {
            input.readFully(document);
            if (input.read() != -1) throw new IOException("Unexpected document data");
        }
        return document;
    }

    static void writeDocument(OutputStream destination, byte[] document) throws IOException {
        if (destination == null) throw new IOException("No destination");
        try (OutputStream output = destination) {
            output.write(document);
        }
    }

    private void saveFile(String url, Uri target) {
        new Thread(() -> {
            try {
                HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
                byte[] document;
                try {
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(10000);
                    connection.setReadTimeout(10000);
                    connection.setRequestProperty("Cookie", CookieManager.getInstance().getCookie(url));
                    document = readDocument(connection);
                } finally {
                    connection.disconnect();
                }
                writeDocument(getContentResolver().openOutputStream(target), document);
                notifyUser("Document saved");
            } catch (Exception error) {
                notifyUser("Secure download failed");
            }
        }).start();
    }

    private void notifyUser(String message) {
        runOnUiThread(() -> android.widget.Toast.makeText(this, message,
                android.widget.Toast.LENGTH_SHORT).show());
    }

    private void refreshWorkspace() {
        String current = web.getUrl();
        if (current == null) {
            web.setVisibility(View.VISIBLE);
            web.loadUrl(ORIGIN + "/");
        } else if (current.startsWith(ORIGIN + "/app/")) {
            // A clinic administrator may have revoked this session while the app was away.
            web.setVisibility(View.INVISIBLE);
            web.loadUrl(current);
        } else {
            web.setVisibility(View.VISIBLE);
        }
    }

    @Override protected void onPause() {
        super.onPause();
        if (checkingLock) return;
        // A permission dialog pauses the activity without leaving the consultation.
        pausedForPermission = mediaRequest != null;
        if (!pausedForPermission) pauseWorkspace();
    }

    @Override protected void onStop() {
        if (pausedForPermission) {
            cancelMediaRequest();
            pauseWorkspace();
        }
        super.onStop();
    }

    private void cancelMediaRequest() {
        if (mediaRequest != null) {
            mediaRequest.deny();
            mediaRequest = null;
        }
    }

    private void pauseWorkspace() {
        backgroundTime = SystemClock.elapsedRealtime();
        web.setVisibility(View.INVISIBLE);
        web.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
        web.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        pausedForPermission = false;
        web.onResume();
        long pausedAt = backgroundTime;
        backgroundTime = -1;
        if (checkingLock || pausedAt < 0) return;
        if (SystemClock.elapsedRealtime() - pausedAt > 60000 && checkDeviceLock()) return;
        refreshWorkspace();
    }
    @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onDestroy(){cancelMediaRequest();if(fileCallback!=null)fileCallback.onReceiveValue(null);web.destroy();super.onDestroy();}
}
