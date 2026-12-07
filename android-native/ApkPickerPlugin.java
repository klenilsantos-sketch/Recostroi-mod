package com.dexlens.apkstudio;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.android.apksig.ApkSigner;
import com.android.tools.smali.baksmali.Baksmali;
import com.android.tools.smali.baksmali.BaksmaliOptions;
import com.android.tools.smali.dexlib2.DexFileFactory;
import com.android.tools.smali.dexlib2.Opcodes;
import com.android.tools.smali.dexlib2.iface.DexFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.reandroid.apk.ApkModule;
import com.reandroid.arsc.chunk.xml.AndroidManifestBlock;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import javax.security.auth.x500.X500Principal;

@CapacitorPlugin(name = "ApkPicker")
public class ApkPickerPlugin extends Plugin {

  private File getProjectsRootDir() {
    File base = getContext().getExternalFilesDir(null);
    if (base == null) base = getContext().getFilesDir();
    File dir = new File(base, "DexLensStudio/Projetos");
    if (!dir.exists()) dir.mkdirs();
    return dir;
  }

  private String saveBytesToPublicDownloads(byte[] data, String fileName) throws Exception {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ContentResolver resolver = getContext().getContentResolver();
      ContentValues values = new ContentValues();
      values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
      values.put(MediaStore.Downloads.MIME_TYPE, "application/vnd.android.package-archive");
      values.put(
          MediaStore.Downloads.RELATIVE_PATH,
          Environment.DIRECTORY_DOWNLOADS + "/DexLensStudio");
      Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
      if (uri != null) {
        try (OutputStream out = resolver.openOutputStream(uri)) {
          if (out != null) {
            out.write(data);
          }
        }
        return "Downloads/DexLensStudio/" + fileName;
      }
    }
    File dlDir =
        new File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            "DexLensStudio");
    if (!dlDir.exists()) dlDir.mkdirs();
    File outFile = new File(dlDir, fileName);
    try (FileOutputStream fos = new FileOutputStream(outFile)) {
      fos.write(data);
    }
    return outFile.getAbsolutePath();
  }

  private void collectSmaliFiles(File dir, File root, List<File> out, int limit) {
    if (out.size() >= limit) return;
    File[] children = dir.listFiles();
    if (children == null) return;
    for (File child : children) {
      if (out.size() >= limit) break;
      if (child.isDirectory()) {
        collectSmaliFiles(child, root, out, limit);
      } else if (child.getName().endsWith(".smali")) {
        out.add(child);
      }
    }
  }

  private String readFileUtf8(File f) throws Exception {
    try (FileInputStream fis = new FileInputStream(f);
        ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
      byte[] buf = new byte[4096];
      int r;
      while ((r = fis.read(buf)) != -1) {
        bos.write(buf, 0, r);
      }
      return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }
  }

  private String drawableToBase64Icon(Drawable drawable) {
    if (drawable == null) return "";
    try {
      Bitmap bmp = Bitmap.createBitmap(48, 48, Bitmap.Config.ARGB_8888);
      Canvas canvas = new Canvas(bmp);
      drawable.setBounds(0, 0, canvas.getWidth(), canvas.getHeight());
      drawable.draw(canvas);
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      bmp.compress(Bitmap.CompressFormat.PNG, 90, out);
      bmp.recycle();
      return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    } catch (Exception ignored) {
      return "";
    }
  }

  @PluginMethod
  public void listInstalledApps(PluginCall call) {
    boolean includeSystem = Boolean.TRUE.equals(call.getBoolean("includeSystem", false));
    PackageManager pm = getContext().getPackageManager();
    List<ApplicationInfo> apps = pm.getInstalledApplications(PackageManager.GET_META_DATA);
    JSArray list = new JSArray();

    for (ApplicationInfo app : apps) {
      if (app.publicSourceDir == null) continue;
      boolean isSystem = (app.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
      if (isSystem && !includeSystem) {
        continue;
      }
      JSObject item = new JSObject();
      item.put("packageName", app.packageName);
      item.put("label", pm.getApplicationLabel(app).toString());
      item.put("apkPath", app.publicSourceDir);
      item.put("isSystem", isSystem);
      File file = new File(app.publicSourceDir);
      item.put("sizeBytes", file.exists() ? file.length() : 0);
      try {
        item.put("iconUrl", drawableToBase64Icon(pm.getApplicationIcon(app)));
      } catch (Exception ignored) {
        item.put("iconUrl", "");
      }
      try {
        PackageInfo info = pm.getPackageInfo(app.packageName, 0);
        item.put("versionName", info.versionName != null ? info.versionName : "1.0");
      } catch (Exception ignored) {
        item.put("versionName", "1.0");
      }
      list.put(item);
    }

    JSObject ret = new JSObject();
    ret.put("apps", list);
    call.resolve(ret);
  }

  @PluginMethod
  public void readApkBase64(PluginCall call) {
    String apkPath = call.getString("apkPath");
    if (apkPath == null || apkPath.isEmpty()) {
      call.reject("apkPath is required");
      return;
    }

    File file = new File(apkPath);
    if (!file.exists()) {
      call.reject("APK file not found: " + apkPath);
      return;
    }

    try (FileInputStream fis = new FileInputStream(file)) {
      byte[] bytes = new byte[(int) file.length()];
      int read = 0;
      while (read < bytes.length) {
        int r = fis.read(bytes, read, bytes.length - read);
        if (r < 0) break;
        read += r;
      }
      JSObject ret = new JSObject();
      ret.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
      ret.put("fileName", file.getName());
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("Failed to read APK: " + e.getMessage());
    }
  }

  @PluginMethod
  public void decompileWithNativeEngine(PluginCall call) {
    String base64 = call.getString("base64");
    String folderName = call.getString("folderName", "projeto_apk");
    String engineId = call.getString("engineId", "arsclib-smali-full");

    if (base64 == null || base64.isEmpty()) {
      call.reject("base64 APK data is required");
      return;
    }

    try {
      byte[] apkBytes = Base64.decode(base64, Base64.DEFAULT);
      File projectDir = new File(getProjectsRootDir(), folderName);
      if (!projectDir.exists()) projectDir.mkdirs();

      File sourceApk = new File(projectDir, "original.apk");
      try (FileOutputStream fos = new FileOutputStream(sourceApk)) {
        fos.write(apkBytes);
      }

      JSObject smaliMap = new JSObject();
      String arscInfo = "";

      if ("arsclib-smali-full".equals(engineId)) {
        try {
          ApkModule module = ApkModule.loadApkFile(sourceApk);
          AndroidManifestBlock manifest = module.getAndroidManifestBlock();
          if (manifest != null) {
            arscInfo =
                manifest.getPackageName()
                    + " v"
                    + manifest.getVersionName()
                    + " (code "
                    + manifest.getVersionCode()
                    + ")";
          }
          module.close();
        } catch (Exception ignored) {
          // Non-fatal ARSCLib metadata read
        }

        try {
          File smaliDir = new File(projectDir, "smali");
          if (!smaliDir.exists()) smaliDir.mkdirs();

          BaksmaliOptions opts = new BaksmaliOptions();
          opts.apiLevel = 35;
          DexFile dexFile = DexFileFactory.loadDexFile(sourceApk, Opcodes.forApi(35));
          Baksmali.disassembleDexFile(dexFile, smaliDir, 4, opts);

          List<File> collected = new ArrayList<>();
          collectSmaliFiles(smaliDir, smaliDir, collected, 180);
          String rootPath = projectDir.getAbsolutePath();
          for (File sf : collected) {
            String rel = sf.getAbsolutePath().substring(rootPath.length() + 1).replace('\\', '/');
            smaliMap.put(rel, readFileUtf8(sf));
          }
        } catch (Exception ignored) {
          // Keep JS DEX fallback if baksmali encounters multi-dex edge cases
        }
      }

      JSObject ret = new JSObject();
      ret.put("projectFolderPath", projectDir.getAbsolutePath());
      ret.put("arscInfo", arscInfo);
      ret.put("smaliFiles", smaliMap);
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("Native decompile failed: " + e.getMessage());
    }
  }

  @PluginMethod
  public void saveProjectFiles(PluginCall call) {
    String folderName = call.getString("folderName", "projeto_apk");
    JSObject filesObj = call.getObject("files");
    if (filesObj == null) {
      call.reject("files object is required");
      return;
    }

    try {
      File projectDir = new File(getProjectsRootDir(), folderName);
      if (!projectDir.exists()) projectDir.mkdirs();

      Iterator<String> keys = filesObj.keys();
      while (keys.hasNext()) {
        String relPath = keys.next();
        String content = filesObj.getString(relPath);
        if (content == null) continue;
        File outFile = new File(projectDir, relPath);
        File parent = outFile.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
          fos.write(content.getBytes(StandardCharsets.UTF_8));
        }
      }

      JSObject ret = new JSObject();
      ret.put("projectFolderPath", projectDir.getAbsolutePath());
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("Failed to save project folder: " + e.getMessage());
    }
  }

  private ApkSigner.SignerConfig buildSignerConfig(String signatureMode, String customSignerName)
      throws Exception {
    if ("new-custom".equals(signatureMode) || "recreate-original".equals(signatureMode)) {
      try {
        String safeName =
            (customSignerName != null && !customSignerName.trim().isEmpty())
                ? customSignerName.trim().replaceAll("[,=+<>#;\"\\\\]", " ")
                : "DexLens Custom Signer";
        String alias =
            "dexlens_key_" + Integer.toHexString((signatureMode + ":" + safeName).hashCode());
        KeyStore androidKs = KeyStore.getInstance("AndroidKeyStore");
        androidKs.load(null);
        if (!androidKs.containsAlias(alias)) {
          KeyPairGenerator kpg =
              KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore");
          kpg.initialize(
              new KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
                  .setKeySize(2048)
                  .setDigests(KeyProperties.DIGEST_SHA256)
                  .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1)
                  .setCertificateSubject(new X500Principal("CN=" + safeName + ", O=DexLensStudio"))
                  .build());
          kpg.generateKeyPair();
        }
        PrivateKey customKey = (PrivateKey) androidKs.getKey(alias, null);
        Certificate[] customChain = androidKs.getCertificateChain(alias);
        if (customKey != null && customChain != null && customChain.length > 0) {
          List<X509Certificate> customCerts = new ArrayList<>();
          for (Certificate c : customChain) {
            customCerts.add((X509Certificate) c);
          }
          return new ApkSigner.SignerConfig.Builder("DEXLENS_CUSTOM", customKey, customCerts)
              .build();
        }
      } catch (Exception ignored) {
        // Fallback to built-in PKCS12 keystore below if device restricts AndroidKeyStore signing
      }
    }

    KeyStore ks = KeyStore.getInstance("PKCS12");
    char[] pass = "dexlens123".toCharArray();
    try (InputStream is = getContext().getAssets().open("dexlens_debug.p12")) {
      ks.load(is, pass);
    }

    PrivateKey privateKey = (PrivateKey) ks.getKey("dexlens", pass);
    Certificate[] chain = ks.getCertificateChain("dexlens");
    List<X509Certificate> certs = new ArrayList<>();
    for (Certificate c : chain) {
      certs.add((X509Certificate) c);
    }
    return new ApkSigner.SignerConfig.Builder("DEXLENS", privateKey, certs).build();
  }

  @PluginMethod
  public void signAndInstallApk(PluginCall call) {
    String base64 = call.getString("base64");
    String fileName = call.getString("fileName", "app_editado_assinado.apk");
    String signatureMode = call.getString("signatureMode", "dexlens-debug");
    String customSignerName = call.getString("customSignerName", "");
    boolean triggerInstall = Boolean.TRUE.equals(call.getBoolean("install", false));

    if (base64 == null || base64.isEmpty()) {
      call.reject("base64 APK data is required");
      return;
    }

    try {
      byte[] rawBytes = Base64.decode(base64, Base64.DEFAULT);
      File cacheDir = getContext().getCacheDir();
      File inputApk = new File(cacheDir, "unsigned_tmp.apk");
      File signedApk = new File(cacheDir, fileName);

      try (FileOutputStream fos = new FileOutputStream(inputApk)) {
        fos.write(rawBytes);
      }

      ApkSigner.SignerConfig signerConfig = buildSignerConfig(signatureMode, customSignerName);

      ApkSigner signer =
          new ApkSigner.Builder(Collections.singletonList(signerConfig))
              .setInputApk(inputApk)
              .setOutputApk(signedApk)
              .setV1SigningEnabled(true)
              .setV2SigningEnabled(true)
              .setV3SigningEnabled(true)
              .build();
      signer.sign();

      byte[] signedBytes = new byte[(int) signedApk.length()];
      try (FileInputStream fis = new FileInputStream(signedApk)) {
        int read = 0;
        while (read < signedBytes.length) {
          int r = fis.read(signedBytes, read, signedBytes.length - read);
          if (r < 0) break;
          read += r;
        }
      }

      // Save directly to Downloads/DexLensStudio so it appears in the phone's Files app
      String publicSavedPath = saveBytesToPublicDownloads(signedBytes, fileName);

      if (triggerInstall) {
        Uri uri =
            FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                signedApk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
      }

      JSObject ret = new JSObject();
      ret.put("signedPath", signedApk.getAbsolutePath());
      ret.put("publicSavedPath", publicSavedPath);
      ret.put("base64", Base64.encodeToString(signedBytes, Base64.NO_WRAP));
      ret.put("fileName", fileName);
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("Native apksig signing failed: " + e.getMessage());
    }
  }
}
