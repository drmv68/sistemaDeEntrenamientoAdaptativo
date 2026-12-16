import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const read = (path) => readFileSync(path, 'utf8');
function patch(path, before, after) {
  const text = read(path);
  if (text.includes(after)) return;
  if (!text.includes(before)) throw Error('Plantilla incompatible en ' + path);
  writeFileSync(
    path,
    text.replace(before, () => after),
  );
}
if (process.argv[2] === 'android') {
  const phone = 'android/app/src/main/java/com/gymadaptativo/app/';
  patch(
    phone + 'MainActivity.java',
    'super.onCreate(savedInstanceState);',
    'registerPlugin(WatchBridgePlugin.class);\n        super.onCreate(savedInstanceState);',
  );
  copyFileSync('phone-android/WatchBridgePlugin.kt', phone + 'WatchBridgePlugin.kt');
  const dep = "implementation 'com.google.android.gms:play-services-wearable:19.0.0'";
  patch('android/app/build.gradle', 'dependencies {', 'dependencies {\n    ' + dep);
  patch('android/settings.gradle', "include ':app'", "include ':app'\ninclude ':wear'");
  const dir = 'android/wear/src/main/java/com/gymadaptativo/wear/';
  mkdirSync(dir, { recursive: true });
  copyFileSync('wear-os/GymWearScreen.kt', dir + 'GymWearScreen.kt');
  writeFileSync(
    'android/wear/build.gradle',
    [
      "apply plugin: 'com.android.application'",
      "android { namespace = 'com.gymadaptativo.wear'",
      '  compileSdk = rootProject.ext.compileSdkVersion',
      "  defaultConfig { applicationId 'com.gymadaptativo.app'",
      '    minSdkVersion 30',
      '    targetSdkVersion rootProject.ext.targetSdkVersion',
      '    versionCode 1',
      "    versionName '1.0' }",
      '}',
      'dependencies { ' + dep + ' }',
      '',
    ].join('\n'),
  );
  writeFileSync(
    'android/wear/src/main/AndroidManifest.xml',
    [
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
      '<uses-feature android:name="android.hardware.type.watch" />',
      '<uses-permission android:name="android.permission.VIBRATE" />',
      '<application android:label="GYM" android:allowBackup="false" android:theme="@android:style/Theme.DeviceDefault.NoActionBar">',
      '<meta-data android:name="com.google.android.wearable.standalone" android:value="false"/>',
      '<activity android:name="com.gymadaptativo.wear.GymWearScreen" android:exported="true">',
      '<intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter>',
      '</activity></application></manifest>',
    ].join('\n'),
  );
} else if (process.argv[2] === 'ios') {
  const path = 'ios/App/App.xcodeproj/project.pbxproj';
  const wrapper = 'ios/App/App/CapacitorView.swift';
  const original = read(wrapper).split('// GYM plugin')[0].trimEnd();
  if (!original.includes('CAPBridgeViewController()') && !original.includes('GymViewController()'))
    throw Error('Revisa el controlador iOS');
  writeFileSync(
    wrapper,
    original.replace('CAPBridgeViewController()', 'GymViewController()') +
      '\n// GYM plugin\n' +
      read('phone-ios/WatchBridgePlugin.swift'),
  );
  writeFileSync(
    'ios/App/GYMWatch.swift',
    read('apple-watch/GYMWatchView.swift') +
      '\n@main struct GymWatchApp: App { var body: some Scene { WindowGroup { GYMWatchView() } } }\n',
  );
  writeFileSync(
    'ios/App/GYMWatch.entitlements',
    '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>com.apple.developer.healthkit</key><true/></dict></plist>',
  );
  // La plantilla de Capacitor está fijada en package.json. No recrear el proyecto ni sus firmas.
  const id = (n) => 'A11CE00000000000000000' + String(n).padStart(2, '0');
  const insert = (kind, n, fields) => {
    const end = '/* End ' + kind + ' section */';
    patch(path, end, id(n) + ' = { isa = ' + kind + '; ' + fields + ' };\n' + end);
  };
  const add = (name, n) => patch(path, name + ' = (', name + ' = (\n                ' + id(n) + ',');
  add('targets', 1);
  add('dependencies', 2);
  add('buildPhases', 3);
  add('children', 4);
  patch(
    path,
    '504EC3041FED79650016851F /* App.app */,',
    '504EC3041FED79650016851F /* App.app */,\n                ' + id(5) + ',',
  );
  insert(
    'PBXNativeTarget',
    1,
    'name = GYMWatch; productName = GYMWatch; productType = "com.apple.product-type.application"; productReference = ' +
      id(5) +
      '; buildPhases = (' +
      id(6) +
      ',); buildConfigurationList = ' +
      id(7) +
      '; buildRules = (); dependencies = ();',
  );
  insert(
    'PBXFileReference',
    4,
    'path = GYMWatch.swift; lastKnownFileType = sourcecode.swift; sourceTree = "<group>";',
  );
  insert(
    'PBXFileReference',
    5,
    'path = GYMWatch.app; explicitFileType = wrapper.application; sourceTree = BUILT_PRODUCTS_DIR;',
  );
  insert('PBXBuildFile', 8, 'fileRef = ' + id(4) + ';');
  insert('PBXBuildFile', 9, 'fileRef = ' + id(5) + '; settings = { ATTRIBUTES = (RemoveHeadersOnCopy, ); };');
  insert(
    'PBXSourcesBuildPhase',
    6,
    'buildActionMask = 2147483647; files = (' + id(8) + ',); runOnlyForDeploymentPostprocessing = 0;',
  );
  insert(
    'XCConfigurationList',
    7,
    'buildConfigurations = (' +
      id(10) +
      ',' +
      id(11) +
      ',); defaultConfigurationName = Release; defaultConfigurationIsVisible = 0;',
  );
  for (const [n, name] of [
    [10, 'Debug'],
    [11, 'Release'],
  ]) {
    insert(
      'XCBuildConfiguration',
      n,
      'name = ' +
        name +
        '; buildSettings = { SDKROOT = watchos; SUPPORTED_PLATFORMS = "watchos watchsimulator"; WATCHOS_DEPLOYMENT_TARGET = 10.0; TARGETED_DEVICE_FAMILY = 4; PRODUCT_BUNDLE_IDENTIFIER = com.gymadaptativo.app.watchkitapp; PRODUCT_NAME = GYMWatch; CURRENT_PROJECT_VERSION = 1; MARKETING_VERSION = 1.0; CODE_SIGN_ENTITLEMENTS = GYMWatch.entitlements; GENERATE_INFOPLIST_FILE = YES; INFOPLIST_KEY_WKApplication = YES; INFOPLIST_KEY_WKCompanionAppBundleIdentifier = com.gymadaptativo.app; INFOPLIST_KEY_NSHealthShareUsageDescription = "Lee el pulso durante tus series cuando lo autorizas."; SKIP_INSTALL = YES; SWIFT_VERSION = 5.0; };',
    );
  }
  const end = '/* End PBXNativeTarget section */';
  patch(
    path,
    end,
    [
      end,
      '/* Begin PBXTargetDependency section */',
      id(2) + ' = { isa = PBXTargetDependency; target = ' + id(1) + '; };',
      '/* End PBXTargetDependency section */',
      '/* Begin PBXCopyFilesBuildPhase section */',
      id(3) +
        ' = { isa = PBXCopyFilesBuildPhase; buildActionMask = 2147483647; dstPath = "$(CONTENTS_FOLDER_PATH)/Watch"; dstSubfolderSpec = 16; files = (' +
        id(9) +
        ',); name = "Embed Watch Content"; runOnlyForDeploymentPostprocessing = 0; };',
      '/* End PBXCopyFilesBuildPhase section */',
    ].join('\n'),
  );
} else throw Error('Indica ios o android');
