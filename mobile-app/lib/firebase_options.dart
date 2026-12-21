import 'package:firebase_core/firebase_core.dart' show FirebaseOptions;
import 'package:flutter/foundation.dart' show defaultTargetPlatform, kIsWeb, TargetPlatform;

class DefaultFirebaseOptions {
  static FirebaseOptions get currentPlatform {
    if (kIsWeb) {
      return web;
    }
    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        return android;
      default:
        return web;
    }
  }

  static const FirebaseOptions web = FirebaseOptions(
    apiKey:            'AIzaSyD5ABq6Ny1OCHYgvmSja8ir10-Ybg4Qlog',
    appId:             '1:370133272962:web:ca0293038acbb68070a79b',
    messagingSenderId: '370133272962',
    projectId:         'beca3-43b1a',
    authDomain:        'beca3-43b1a.firebaseapp.com',
    databaseURL:       'https://beca3-43b1a-default-rtdb.firebaseio.com',
    storageBucket:     'beca3-43b1a.firebasestorage.app',
  );

  static const FirebaseOptions android = FirebaseOptions(
    apiKey:            'AIzaSyCCIcDgX6txnUk1JBiAVKws0kl0Cg0k1KM',
    appId:             '1:370133272962:android:ca0293038acbb68070a79b',
    messagingSenderId: '370133272962',
    projectId:         'beca3-43b1a',
    databaseURL:       'https://beca3-43b1a-default-rtdb.firebaseio.com',
    storageBucket:     'beca3-43b1a.firebasestorage.app',
  );
}
