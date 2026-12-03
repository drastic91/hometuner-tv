package com.example.hometunertv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;

/**
 * HomeTuner TV for Google TV. The screens are the web files in assets (shared with the LG app);
 * the picture is a native player behind a see-through WebView.
 */
public class MainActivity extends Activity {
    private static final String PAGE = "file:///android_asset/index.html";
    private static final String[] PHILO_PACKAGES = { "com.philo.philo.google", "com.philo.philo" };
    // The page is laid out 1920 wide; the picture window below matches index.html.
    private static final int PAGE_WIDTH = 1920;
    private static final int WIN_LEFT = 64, WIN_TOP = 132, WIN_WIDTH = 640, WIN_HEIGHT = 360;

    private FrameLayout root;
    private PlayerView view;
    private WebView web;
    private ExoPlayer player;
    private String url;          // what the page asked to play
    private boolean windowed;
    private boolean started, ready;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        view = new PlayerView(this);
        view.setUseController(false);
        view.setFocusable(false);
        root.addView(view);

        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setTextZoom(100);
        // The bundled page reads the tuner and guide server over http. Only bundled files are ever loaded.
        settings.setAllowFileAccess(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                return true;     // never leave the bundled page
            }

            @Override
            public void onPageFinished(WebView w, String page) {
                ready = true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        root.addView(web);
        setContentView(root);

        root.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (r - l != or - ol || b - t != ob - ot) root.post(this::placeVideo);
        });
        web.requestFocus();
        web.loadUrl(PAGE);
    }

    @Override
    protected void onStart() {
        super.onStart();
        started = true;
        if (ready) script("btvVisible(true)");
    }

    // Releasing the player when the app is not showing frees the tuner.
    @Override
    protected void onStop() {
        super.onStop();
        started = false;
        if (ready) script("btvVisible(false)");
        releasePlayer();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        releasePlayer();
        root.removeView(web);
        web.destroy();
    }

    private void script(String code) {
        web.evaluateJavascript(code, null);
    }

    /* ---------- playback ---------- */

    private void startPlayer() {
        if (!started || url == null) return;
        if (player == null) {
            player = new ExoPlayer.Builder(this).build();
            view.setPlayer(player);
            player.addListener(new Player.Listener() {
                @Override
                public void onPlaybackStateChanged(int state) {
                    if (state == Player.STATE_READY) script("btvPlaying()");
                    if (state == Player.STATE_ENDED) script("btvError('stream ended')");
                }

                @Override
                public void onPlayerError(PlaybackException error) {
                    script("btvError('" + error.getErrorCodeName() + "')");
                }
            });
        }
        player.setMediaItem(new MediaItem.Builder()
                .setUri(url)
                .setMimeType(MimeTypes.VIDEO_MP2T)
                .build());
        player.prepare();
        player.play();
    }

    private void releasePlayer() {
        if (player == null) return;
        view.setPlayer(null);
        player.release();
        player = null;
    }

    private void placeVideo() {
        FrameLayout.LayoutParams place;
        if (windowed && root.getWidth() > 0) {
            float scale = root.getWidth() / (float) PAGE_WIDTH;
            place = new FrameLayout.LayoutParams(
                    Math.round(WIN_WIDTH * scale), Math.round(WIN_HEIGHT * scale));
            place.leftMargin = Math.round(WIN_LEFT * scale);
            place.topMargin = Math.round(WIN_TOP * scale);
        } else {
            place = new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        }
        view.setLayoutParams(place);
    }

    /* ---------- remote ---------- */

    /** Translates remote buttons into the key numbers app.js already understands. */
    private static int pageKey(int key) {
        switch (key) {
            case KeyEvent.KEYCODE_DPAD_LEFT: return 37;
            case KeyEvent.KEYCODE_DPAD_UP: return 38;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 39;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 40;
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: return 13;
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_PAGE_UP: return 33;
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
            case KeyEvent.KEYCODE_PAGE_DOWN: return 34;
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_ESCAPE: return 461;
            default: return 0;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = pageKey(event.getKeyCode());
        if (code == 0) return super.dispatchKeyEvent(event);   // volume and the rest
        if (!ready) return code != 461 || super.dispatchKeyEvent(event);
        // Holding an arrow repeats; holding OK or Back does not.
        boolean repeatBlocked = (code == 13 || code == 461) && event.getRepeatCount() > 0;
        if (event.getAction() == KeyEvent.ACTION_DOWN && !repeatBlocked) script("btvKey(" + code + ")");
        return true;
    }

    /* ---------- calls from the page (they arrive off the main thread) ---------- */

    private class Bridge {
        @JavascriptInterface
        public void play(String address) {
            runOnUiThread(() -> {
                url = address;
                startPlayer();
            });
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> {
                url = null;
                if (player != null) {
                    player.stop();
                    player.clearMediaItems();
                }
            });
        }

        @JavascriptInterface
        public void windowed(boolean small) {
            runOnUiThread(() -> {
                windowed = small;
                placeVideo();
            });
        }

        @JavascriptInterface
        public void keyboard(boolean show) {
            runOnUiThread(() -> {
                InputMethodManager keys = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                if (show) {
                    web.requestFocus();
                    keys.showSoftInput(web, 0);
                } else {
                    keys.hideSoftInputFromWindow(web.getWindowToken(), 0);
                }
            });
        }

        /** Returns an empty string on success, otherwise why Philo could not be opened. */
        @JavascriptInterface
        public String openPhilo() {
            for (String name : PHILO_PACKAGES) {
                Intent open = getPackageManager().getLeanbackLaunchIntentForPackage(name);
                if (open == null) open = getPackageManager().getLaunchIntentForPackage(name);
                if (open == null) continue;
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    startActivity(open);
                    return "";
                } catch (Exception e) {
                    return e.getClass().getSimpleName();
                }
            }
            return "the Philo app was not found";
        }

        /** This device's address on the home network, to label its tuner. */
        @JavascriptInterface
        public String ip() {
            try {
                for (NetworkInterface net : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!net.isUp() || net.isLoopback()) continue;
                    for (InetAddress a : Collections.list(net.getInetAddresses())) {
                        if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
                    }
                }
            } catch (Exception ignored) {
                // Without it the Tuners screen shows plain addresses.
            }
            return "";
        }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(MainActivity.this::finish);
        }
    }
}
