import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.preceptora.mobile',
  appName: 'Preceptora',
  webDir: 'dist',
  backgroundColor: '#110c09',
  android: {
    // permite falar com um servidor proprio na rede local (http://192.168.x.x), como Ollama ou LM Studio
    allowMixedContent: true,
  },
  plugins: {
    SplashScreen: { launchAutoHide: false, backgroundColor: '#110c09', showSpinner: false },
    StatusBar: { style: 'DARK', backgroundColor: '#110c09', overlaysWebView: false },
  },
}

export default config
