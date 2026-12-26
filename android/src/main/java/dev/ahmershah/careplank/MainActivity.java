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
import java.io.InputStream;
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
    private ValueCallback<Uri[]> fileCallback;
    private String downloadUrl;
    private long backgroundTime;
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
        frame.setOnApplyWindowInsetsListener((layout,insets)->{
            if(Build.VERSION.SDK_INT>=30){android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime());layout.setPadding(bars.left,bars.top,bars.right,bars.bottom);}
            else layout.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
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
            @Override public void onReceivedError(WebView view,WebResourceRequest req,WebResourceError error){if(req.isForMainFrame()){failed=true;unavailable.setVisibility(View.VISIBLE);}}
            @Override public void onPageFinished(WebView view,String url){if(!failed)unavailable.setVisibility(View.GONE);}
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
            Uri uri=Uri.parse(url);if(!isLocal(uri)||uri.getPath()==null||!(uri.getPath().startsWith("/app/attachment/")||uri.getPath().startsWith("/app/export/")||uri.getPath().equals("/app/export-account")))return;
            downloadUrl=url;Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT);save.setType("application/octet-stream");save.addCategory(Intent.CATEGORY_OPENABLE);save.putExtra(Intent.EXTRA_TITLE,android.webkit.URLUtil.guessFileName(url,disposition,mime));startActivityForResult(save,SAVE);
        });
        if(!checkDeviceLock())web.loadUrl(ORIGIN+"/");
    }
    private boolean isLocal(Uri uri){return uri!=null&&"http".equals(uri.getScheme())&&"127.0.0.1".equals(uri.getHost())&&uri.getPort()==4310&&uri.getUserInfo()==null;}
    private boolean checkDeviceLock(){
        KeyguardManager keyguard=(KeyguardManager)getSystemService(KEYGUARD_SERVICE);
        if(keyguard!=null&&keyguard.isDeviceSecure()){
            Intent intent=keyguard.createConfirmDeviceCredentialIntent("Unlock Careplank","Confirm your device credentials to open the workspace.");
            if(intent!=null){checkingLock=true;web.setVisibility(View.INVISIBLE);startActivityForResult(intent,LOCK);return true;}
        }
        return false;
    }
    private void grantMedia(){if(mediaRequest==null)return;boolean permitted=true;for(String resource:mediaRequest.getResources()){String permission=PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)?Manifest.permission.CAMERA:Manifest.permission.RECORD_AUDIO;if(checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED)permitted=false;}if(permitted)mediaRequest.grant(mediaRequest.getResources());else mediaRequest.deny();mediaRequest=null;}
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){super.onRequestPermissionsResult(request,permissions,results);if(request==MEDIA)grantMedia();}
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==LOCK){checkingLock=false;if(result==RESULT_OK){web.setVisibility(View.VISIBLE);if(web.getUrl()==null)web.loadUrl(ORIGIN+"/");else web.reload();}else finish();}
        else if(request==CHOOSE&&fileCallback!=null){fileCallback.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);fileCallback=null;}
        else if(request==SAVE&&result==RESULT_OK&&data!=null&&data.getData()!=null&&downloadUrl!=null){Uri target=data.getData();String url=downloadUrl;downloadUrl=null;saveFile(url,target);}
    }
    private void saveFile(String url,Uri target){new Thread(()->{
        HttpURLConnection connection=null;
        try{
            connection=(HttpURLConnection)new URL(url).openConnection();connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(10000);connection.setReadTimeout(10000);connection.setRequestProperty("Cookie",CookieManager.getInstance().getCookie(url));
            if(connection.getResponseCode()!=200)throw new IllegalStateException("Unauthorized download");
            int length=connection.getContentLength();if(length<0||length>2*1024*1024)throw new IllegalStateException("Invalid file size");
            try(InputStream input=connection.getInputStream();OutputStream output=getContentResolver().openOutputStream(target)){if(output==null)throw new IllegalStateException("No destination");byte[] buffer=new byte[8192];int count,total=0;while((count=input.read(buffer))!=-1){total+=count;if(total>2*1024*1024)throw new IllegalStateException("File too large");output.write(buffer,0,count);}}
            runOnUiThread(()->android.widget.Toast.makeText(this,"Document saved",android.widget.Toast.LENGTH_SHORT).show());
        }catch(Exception e){runOnUiThread(()->android.widget.Toast.makeText(this,"Secure download failed",android.widget.Toast.LENGTH_SHORT).show());}finally{if(connection!=null)connection.disconnect();}
    }).start();}
    @Override protected void onPause(){super.onPause();if(!checkingLock){backgroundTime=SystemClock.elapsedRealtime();web.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))",null);web.onPause();CookieManager.getInstance().flush();}}
    @Override protected void onResume(){super.onResume();if(web==null)return;web.onResume();if(!checkingLock&&backgroundTime>0&&SystemClock.elapsedRealtime()-backgroundTime>60000)checkDeviceLock();backgroundTime=0;}
    @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onDestroy(){if(mediaRequest!=null)mediaRequest.deny();if(fileCallback!=null)fileCallback.onReceiveValue(null);web.destroy();super.onDestroy();}
}
