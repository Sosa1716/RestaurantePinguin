import { Injectable } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { ToastController } from '@ionic/angular';
import { filter } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class PwaService {
  private installPrompt: any = null;
  public canInstall = false;

  constructor(
    private swUpdate: SwUpdate,
    private toastCtrl: ToastController
  ) {
    this.listenForInstallPrompt();
    this.listenForUpdates();
  }

  /** Captura el evento del navegador para "Agregar a pantalla de inicio" */
  private listenForInstallPrompt() {
    window.addEventListener('beforeinstallprompt', (e: Event) => {
      e.preventDefault();
      this.installPrompt = e;
      this.canInstall = true;
    });

    window.addEventListener('appinstalled', () => {
      this.installPrompt = null;
      this.canInstall = false;
    });
  }

  /** Muestra el banner nativo de instalación */
  async promptInstall(): Promise<boolean> {
    if (!this.installPrompt) return false;
    this.installPrompt.prompt();
    const { outcome } = await this.installPrompt.userChoice;
    if (outcome === 'accepted') {
      this.installPrompt = null;
      this.canInstall = false;
    }
    return outcome === 'accepted';
  }

  /** Detecta nuevas versiones del Service Worker y avisa al usuario */
  private listenForUpdates() {
    if (!this.swUpdate.isEnabled) return;

    this.swUpdate.versionUpdates
      .pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'))
      .subscribe(() => this.mostrarToastActualizacion());
  }

  private async mostrarToastActualizacion() {
    const toast = await this.toastCtrl.create({
      message: 'Nueva versión disponible',
      position: 'top',
      color: 'primary',
      buttons: [
        {
          text: 'Actualizar',
          handler: () => {
            this.swUpdate.activateUpdate().then(() => document.location.reload());
          },
        },
        { text: 'Después', role: 'cancel' },
      ],
    });
    await toast.present();
  }

  /** Verifica si la app ya está instalada como PWA */
  get isInstalledPwa(): boolean {
    return window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as any).standalone === true;
  }
}

