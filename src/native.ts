// Integracao com o Android: botao voltar, barra de status e tela de abertura. No navegador nao faz nada.

import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { historyOpen, tab } from './app/state.ts'

export async function initNative(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await StatusBar.setStyle({ style: Style.Dark })
    await StatusBar.setBackgroundColor({ color: '#110c09' })
  } catch {
    /* algumas versoes do Android ignoram */
  }
  // voltar: fecha o historico, depois volta para o chat, e so entao sai do app
  await CapApp.addListener('backButton', () => {
    if (historyOpen.value) historyOpen.value = false
    else if (tab.value !== 'chat') tab.value = 'chat'
    else void CapApp.minimizeApp()
  })
}

export function hideSplash(): void {
  if (Capacitor.isNativePlatform()) void SplashScreen.hide({ fadeOutDuration: 200 })
}
