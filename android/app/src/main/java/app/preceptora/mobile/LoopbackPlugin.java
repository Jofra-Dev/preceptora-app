package app.preceptora.mobile;

import android.app.Activity;
import android.content.Intent;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;

/**
 * Servidor HTTP minimo em 127.0.0.1 para receber o retorno do login "Sign in with ChatGPT".
 * A OpenAI so aceita http://127.0.0.1:PORTA/auth/callback como endereco de retorno (nao aceita esquema proprio nem localhost).
 *
 * Regras de seguranca: escuta so no loopback; so aceita GET no caminho combinado, com o Host certo e o `state`
 * esperado (uma unica vez); qualquer outra requisicao e recusada e NAO consome o login em andamento.
 */
@CapacitorPlugin(name = "Loopback")
public class LoopbackPlugin extends Plugin {
    private static final String COMPLETE_SCRIPT = "history.replaceState(null,'','/auth/complete');";

    private final Object lock = new Object();
    private ServerSocket server;
    private volatile boolean closed = true;

    @PluginMethod
    public void start(PluginCall call) {
        final String path = call.getString("path");
        final String state = call.getString("state");
        long timeoutMs = call.getLong("timeoutMs", 300000L);
        if (path == null || !path.startsWith("/") || state == null || state.length() < 16) {
            call.reject("path and state are required");
            return;
        }
        closeServer();
        final ServerSocket s;
        try {
            s = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
            s.setSoTimeout(1000);
        } catch (IOException e) {
            call.reject("could not open the local sign-in port");
            return;
        }
        synchronized (lock) {
            server = s;
            closed = false;
        }
        final int port = s.getLocalPort();
        final long deadline = System.currentTimeMillis() + timeoutMs;
        Thread t = new Thread(() -> acceptLoop(s, port, path, state, deadline), "loopback-signin");
        t.setDaemon(true);
        t.start();
        JSObject out = new JSObject();
        out.put("port", port);
        call.resolve(out);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        closeServer();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        closeServer();
    }

    private void closeServer() {
        synchronized (lock) {
            closed = true;
            if (server != null) {
                try {
                    server.close();
                } catch (IOException ignored) {
                }
                server = null;
            }
        }
    }

    private void acceptLoop(ServerSocket s, int port, String path, String state, long deadline) {
        while (!closed && System.currentTimeMillis() < deadline) {
            Socket sock;
            try {
                sock = s.accept();
            } catch (SocketTimeoutException e) {
                continue;
            } catch (IOException e) {
                break;
            }
            try {
                if (handle(sock, port, path, state)) break;
            } catch (Exception ignored) {
                // uma conexao ruim nunca derruba o login em andamento
            } finally {
                try {
                    sock.close();
                } catch (IOException ignored) {
                }
            }
        }
        closeServer();
    }

    /** Devolve true quando o retorno valido chegou (e o servidor deve fechar). */
    private boolean handle(Socket sock, int port, String path, String state) throws IOException {
        sock.setSoTimeout(10000);
        BufferedReader in = new BufferedReader(new InputStreamReader(sock.getInputStream(), StandardCharsets.ISO_8859_1));
        String requestLine = in.readLine();
        if (requestLine == null || requestLine.length() > 4096) return false;
        String host = null;
        String line;
        int guard = 0;
        while ((line = in.readLine()) != null && !line.isEmpty() && guard++ < 64) {
            if (line.regionMatches(true, 0, "host:", 0, 5)) host = line.substring(5).trim();
        }
        String[] parts = requestLine.split(" ");
        if (parts.length < 2 || !"GET".equals(parts[0]) || !("127.0.0.1:" + port).equals(host)) {
            respond(sock, 404, "Not found");
            return false;
        }
        String target = parts[1];
        int q = target.indexOf('?');
        String reqPath = q >= 0 ? target.substring(0, q) : target;
        if (!path.equals(reqPath)) {
            respond(sock, 404, "Not found");
            return false;
        }
        Map<String, String> params = new HashMap<>();
        int stateCount = 0;
        String gotState = "";
        if (q >= 0) {
            for (String pair : target.substring(q + 1).split("&")) {
                if (pair.isEmpty()) continue;
                int eq = pair.indexOf('=');
                String k = decode(eq >= 0 ? pair.substring(0, eq) : pair);
                String v = eq >= 0 ? decode(pair.substring(eq + 1)) : "";
                if ("state".equals(k)) {
                    stateCount++;
                    gotState = v;
                }
                params.put(k, v);
            }
        }
        boolean stateOk = stateCount == 1 && MessageDigest.isEqual(gotState.getBytes(StandardCharsets.UTF_8), state.getBytes(StandardCharsets.UTF_8));
        if (!stateOk) {
            respond(sock, 400, "Invalid sign-in state. Return to the browser tab that started sign-in.");
            return false; // requisicao estranha no loopback: nao consome o login
        }
        respondDone(sock);
        JSObject p = new JSObject();
        for (Map.Entry<String, String> e : params.entrySet()) p.put(e.getKey(), e.getValue());
        JSObject data = new JSObject();
        data.put("params", p);
        notifyListeners("callback", data, true);
        bringToFront();
        return true;
    }

    private static String decode(String s) {
        try {
            return URLDecoder.decode(s, "UTF-8");
        } catch (Exception e) {
            return s;
        }
    }

    private void bringToFront() {
        try {
            Activity a = getActivity();
            if (a == null) return;
            Intent i = new Intent(a, a.getClass());
            i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
            a.startActivity(i);
        } catch (Exception ignored) {
            // se o Android nao deixar, a pagina pede para a pessoa voltar ao app
        }
    }

    private void respondDone(Socket sock) throws IOException {
        String hash;
        try {
            hash = Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(COMPLETE_SCRIPT.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        } catch (Exception e) {
            hash = "";
        }
        String html = "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Preceptora</title>"
            + "<style>body{font:18px system-ui;background:#110c09;color:#f6ece4;display:grid;place-items:center;height:100vh;margin:0;text-align:center;padding:24px}"
            + "h1{font-size:24px;margin:0 0 8px}p{color:#b9a797;margin:4px 0}</style></head><body><div><h1>Pronto!</h1>"
            + "<p>Volte para o Preceptora. Você pode fechar esta aba.</p><p>Return to Preceptora. You can close this tab.</p></div>"
            + "<script>" + COMPLETE_SCRIPT + "</script></body></html>";
        write(sock, 200, html, "default-src 'none'; script-src 'sha256-" + hash + "'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    }

    private void respond(Socket sock, int status, String text) throws IOException {
        write(sock, status, text, "default-src 'none'");
    }

    private void write(Socket sock, int status, String body, String csp) throws IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        String reason = status == 200 ? "OK" : status == 400 ? "Bad Request" : "Not Found";
        String type = status == 200 ? "text/html; charset=utf-8" : "text/plain; charset=utf-8";
        String head = "HTTP/1.1 " + status + " " + reason + "\r\nContent-Type: " + type + "\r\nContent-Length: " + b.length
            + "\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: " + csp + "\r\nConnection: close\r\n\r\n";
        OutputStream out = sock.getOutputStream();
        out.write(head.getBytes(StandardCharsets.ISO_8859_1));
        out.write(b);
        out.flush();
    }
}
