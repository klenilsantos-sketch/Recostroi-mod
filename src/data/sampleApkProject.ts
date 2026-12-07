import type { ApkProject, ApkVirtualFile } from '../lib/apkEngine';

function createVirtualFile(
  path: string,
  kind: ApkVirtualFile['kind'],
  content: string,
  editable = true
): ApkVirtualFile {
  return {
    path,
    name: path.split('/').pop() || path,
    kind,
    editable,
    wasBinaryXml: false,
    content,
    originalContent: content,
    sizeBytes: new TextEncoder().encode(content).byteLength,
  };
}

export function createSampleApkProject(): ApkProject {
  const files: Record<string, ApkVirtualFile> = {};

  const list: ApkVirtualFile[] = [
    createVirtualFile(
      'AndroidManifest.xml',
      'xml',
      `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.lojafacil.app"
    android:versionCode="24"
    android:versionName="2.4.1">

  <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35" />
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.CAMERA" />

  <application
      android:allowBackup="true"
      android:label="@string/app_name"
      android:theme="@style/Theme.LojaFacil">
    <activity
        android:name=".ui.LoginActivity"
        android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>
    <activity android:name=".ui.HomeActivity" android:exported="false" />
    <activity android:name=".ui.CheckoutActivity" android:exported="false" />
  </application>
</manifest>`
    ),
    createVirtualFile(
      'res/layout/activity_login.xml',
      'xml',
      `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="24dp"
    android:background="@color/bg_screen">

  <TextView
      android:id="@+id/txt_titulo_login"
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:text="@string/login_welcome"
      android:textSize="22sp"
      android:textColor="@color/text_primary" />

  <EditText
      android:id="@+id/input_email"
      android:layout_width="match_parent"
      android:layout_height="48dp"
      android:hint="@string/hint_email"
      android:inputType="textEmailAddress" />

  <EditText
      android:id="@+id/input_senha"
      android:layout_width="match_parent"
      android:layout_height="48dp"
      android:hint="@string/hint_password"
      android:inputType="textPassword" />

  <Button
      android:id="@+id/btn_entrar"
      android:layout_width="match_parent"
      android:layout_height="52dp"
      android:text="@string/btn_login_label"
      android:backgroundTint="@color/btn_primary"
      android:textColor="#FFFFFF" />

  <Button
      android:id="@+id/btn_esqueci_senha"
      android:layout_width="wrap_content"
      android:layout_height="40dp"
      android:text="@string/btn_forgot_password"
      android:background="@android:color/transparent"
      android:textColor="@color/accent_blue" />

</LinearLayout>`
    ),
    createVirtualFile(
      'res/layout/activity_home.xml',
      'xml',
      `<?xml version="1.0" encoding="utf-8"?>
<ScrollView xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@color/bg_screen">

  <LinearLayout
      android:layout_width="match_parent"
      android:layout_height="wrap_content"
      android:orientation="vertical"
      android:padding="16dp">

    <TextView
        android:id="@+id/txt_preco_destaque"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="R$ 149,90"
        android:textSize="26sp"
        android:textColor="@color/text_primary" />

    <Button
        android:id="@+id/btn_comprar_agora"
        android:layout_width="match_parent"
        android:layout_height="54dp"
        android:text="@string/btn_buy_now"
        android:backgroundTint="@color/btn_buy"
        android:textColor="#FFFFFF" />

    <Button
        android:id="@+id/btn_abrir_carrinho"
        android:layout_width="match_parent"
        android:layout_height="48dp"
        android:text="@string/btn_cart"
        android:backgroundTint="@color/btn_secondary"
        android:textColor="#FFFFFF" />

  </LinearLayout>
</ScrollView>`
    ),
    createVirtualFile(
      'res/values/strings.xml',
      'xml',
      `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="app_name">LojaFácil</string>
  <string name="login_welcome">Acesse sua conta</string>
  <string name="hint_email">Digite seu e-mail</string>
  <string name="hint_password">Digite sua senha</string>
  <string name="btn_login_label">Entrar agora</string>
  <string name="btn_forgot_password">Esqueci minha senha</string>
  <string name="btn_buy_now">Comprar Agora</string>
  <string name="btn_cart">Ver Carrinho</string>
</resources>`
    ),
    createVirtualFile(
      'res/values/colors.xml',
      'xml',
      `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="bg_screen">#0F172A</color>
  <color name="text_primary">#F8FAFC</color>
  <color name="btn_primary">#2563EB</color>
  <color name="btn_buy">#EA580C</color>
  <color name="btn_secondary">#334155</color>
  <color name="accent_blue">#38BDF8</color>
</resources>`
    ),
    createVirtualFile(
      'smali/com/lojafacil/app/ui/LoginActivity.smali',
      'code',
      `.class public Lcom/lojafacil/app/ui/LoginActivity;
.super Landroidx/appcompat/app/AppCompatActivity;

.method protected onCreate(Landroid/os/Bundle;)V
    .locals 2
    invoke-super {p0, p1}, Landroidx/appcompat/app/AppCompatActivity;->onCreate(Landroid/os/Bundle;)V
    const v0, 0x7f0b001c  # layout: activity_login
    invoke-virtual {p0, v0}, Lcom/lojafacil/app/ui/LoginActivity;->setContentView(I)V

    # Localiza o botão btn_entrar e conecta o clique ao método autenticarUsuario()
    const v0, 0x7f08005a  # id: btn_entrar
    invoke-virtual {p0, v0}, Lcom/lojafacil/app/ui/LoginActivity;->findViewById(I)Landroid/view/View;
    move-result-object v0
    new-instance v1, Lcom/lojafacil/app/ui/LoginActivity$1;
    invoke-direct {v1, p0}, Lcom/lojafacil/app/ui/LoginActivity$1;-><init>(Lcom/lojafacil/app/ui/LoginActivity;)V
    invoke-virtual {v0, v1}, Landroid/view/View;->setOnClickListener(Landroid/view/View$OnClickListener;)V
    return-void
.end method

.method public autenticarUsuario(Ljava/lang/String;Ljava/lang/String;)V
    .locals 1
    # Envia POST para https://api.lojafacil.exemplo/v2/auth/login
    const-string v0, "https://api.lojafacil.exemplo/v2/auth/login"
    return-void
.end method`
    ),
    createVirtualFile(
      'smali/com/lojafacil/app/ui/HomeActivity.smali',
      'code',
      `.class public Lcom/lojafacil/app/ui/HomeActivity;
.super Landroidx/appcompat/app/AppCompatActivity;

.method protected onCreate(Landroid/os/Bundle;)V
    .locals 2
    invoke-super {p0, p1}, Landroidx/appcompat/app/AppCompatActivity;->onCreate(Landroid/os/Bundle;)V
    const v0, 0x7f0b001d  # layout: activity_home
    invoke-virtual {p0, v0}, Lcom/lojafacil/app/ui/HomeActivity;->setContentView(I)V

    # Botão Comprar Agora abre a CheckoutActivity
    const v0, 0x7f080061  # id: btn_comprar_agora
    invoke-virtual {p0, v0}, Lcom/lojafacil/app/ui/HomeActivity;->findViewById(I)Landroid/view/View;
    move-result-object v0
    return-void
.end method`
    ),
    createVirtualFile(
      'assets/config.json',
      'resource',
      `{
  "appName": "LojaFácil",
  "apiBaseUrl": "https://api.lojafacil.exemplo/v2",
  "checkoutEnabled": true,
  "currency": "BRL"
}`
    ),
  ];

  for (const f of list) {
    files[f.path] = f;
  }

  return {
    meta: {
      fileName: 'LojaFacil_v2.4.1_exemplo.apk',
      appName: 'LojaFácil',
      packageName: 'com.lojafacil.app',
      versionName: '2.4.1',
      versionCode: '24',
      minSdk: '24',
      targetSdk: '35',
      permissions: ['android.permission.INTERNET', 'android.permission.CAMERA'],
      activities: ['.ui.LoginActivity', '.ui.HomeActivity', '.ui.CheckoutActivity'],
      totalFiles: list.length,
      isSample: true,
      originalSignature: {
        certFile: 'META-INF/CERT.RSA',
        sfFile: 'META-INF/CERT.SF',
        subject: 'CN=LojaFacil Oficial, O=LojaFacil Ltda, C=BR',
        sha256: '4A:91:C2:0F:7E:88:3B:12:D5:44:9A:20:E1:6B:70:C3:19:52:8A:04:B7:6E:33:11:F0:8D:22:6C:55:91:E8:02',
        hasV1Signature: true,
      },
    },
    files,
    orderedPaths: list.map((f) => f.path).sort((a, b) => a.localeCompare(b)),
  };
}
