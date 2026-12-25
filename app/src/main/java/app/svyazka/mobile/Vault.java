package app.svyazka.mobile;

import android.content.*;
import android.security.keystore.*;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import static java.nio.charset.StandardCharsets.UTF_8;

final class Vault {
    private final SharedPreferences prefs;
    private static final String ALIAS = "svyazka.data.v1";
    Vault(Context ctx) { prefs = ctx.getSharedPreferences("private", Context.MODE_PRIVATE); }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator g = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return g.generateKey();
    }
    synchronized String read(String name) throws Exception {
        String value = prefs.getString(name, null);
        if (value == null) return "";
        String[] parts = value.split(":",2);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], 2)));
        cipher.updateAAD(name.getBytes(UTF_8));
        return new String(cipher.doFinal(Base64.decode(parts[1], 2)), UTF_8);
    }
    synchronized void save(String name, String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        cipher.updateAAD(name.getBytes(UTF_8));
        String data = Base64.encodeToString(cipher.getIV(), 2) + ":" + Base64.encodeToString(cipher.doFinal(value.getBytes(UTF_8)), 2);
        if (!prefs.edit().putString(name,data).commit()) throw new java.io.IOException();
    }
    synchronized void clear() throws Exception {
        if (!prefs.edit().clear().commit()) throw new java.io.IOException();
    }
}
