import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular';
import { ApiService } from '../services/api.service';
import { Orden } from '../models/restaurant.models';

@Component({
  selector: 'app-tab3',
  templateUrl: 'tab3.page.html',
  styleUrls: ['tab3.page.scss'],
  standalone: false,
})
export class Tab3Page implements OnInit, OnDestroy {
  public ordenes: Orden[] = [];
  public filtro: 'todas' | 'activas' | 'listas' | 'entregadas' = 'activas';
  public loading = false;
  public errorMessage: string | null = null;
  public ultimoSync = '';
  private pollingInterval: any = null;
  private hasLoadedOnce = false;

  constructor(
    private apiService: ApiService,
    private route: ActivatedRoute,
    private toastCtrl: ToastController,
    private alertCtrl: AlertController,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.route.queryParams.subscribe((params) => {
      if (params['filtro'] && ['todas', 'activas', 'listas', 'entregadas'].includes(params['filtro'])) {
        this.filtro = params['filtro'];
      }
      if (params['ordenId'] && this.apiService.getToken()) {
        this.cargarOrdenes();
      }
    });

    if (this.apiService.getToken() && !this.hasLoadedOnce) {
      this.cargarOrdenes();
    }
  }

  ionViewWillEnter() {
    this.cargarOrdenes(null, this.hasLoadedOnce && this.ordenes.length > 0);
    this.startPolling();
  }

  ionViewWillLeave() {
    this.stopPolling();
  }

  ngOnDestroy() {
    this.stopPolling();
  }

  startPolling() {
    this.stopPolling();
    this.pollingInterval = setInterval(() => {
      this.cargarOrdenes(null, true);
    }, 8000); // Sincronización cada 8s — balance entre frescura y carga del servidor
  }

  stopPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  cargarOrdenes(event?: any, silent = false) {
    if (!this.apiService.getToken()) {
      if (event) event.target.complete();
      return;
    }

    if (!silent) {
      this.loading = true;
      this.errorMessage = null;
    }

    this.apiService.getOrdenes().subscribe({
      next: (data) => {
        this.ngZone.run(() => {
          this.hasLoadedOnce = true;
          this.ordenes = data || [];
          this.errorMessage = null;
          this.ultimoSync = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          if (!silent) this.loading = false;
          this.cdr.detectChanges();
          if (event) event.target.complete();
        });
      },
      error: (err) => {
        this.ngZone.run(() => {
          if (!silent) {
            this.loading = false;
            if (err.status !== 401) {
              this.errorMessage =
                err.name === 'TimeoutError'
                  ? 'El servidor tardó demasiado en responder. Toca Reintentar.'
                  : 'No se pudieron cargar las órdenes desde el servidor.';
            }
          }
          this.cdr.detectChanges();
          if (event) event.target.complete();
        });
      },
    });
  }

  get ordenesFiltradas(): Orden[] {
    if (this.filtro === 'activas') {
      return this.ordenes.filter((o) => ['pendiente', 'preparando', 'listo'].includes(o.estado));
    }
    if (this.filtro === 'listas') {
      return this.ordenes.filter((o) => o.estado === 'listo');
    }
    if (this.filtro === 'entregadas') {
      return this.ordenes.filter((o) => o.estado === 'entregado');
    }
    return this.ordenes;
  }

  get countListasParaServir(): number {
    return this.ordenes.filter((o) => o.estado === 'listo').length;
  }

  get countEnPreparacion(): number {
    return this.ordenes.filter((o) => o.estado === 'preparando').length;
  }

  get countPendientes(): number {
    return this.ordenes.filter((o) => o.estado === 'pendiente').length;
  }

  async marcarComoEntregado(orden: Orden) {
    const alert = await this.alertCtrl.create({
      header: `¿Entregar Comanda #${orden.id}?`,
      message: `Confirmar que los platillos ya fueron llevados a la Mesa #${orden.mesa?.numero}.`,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Confirmar Entrega',
          handler: () => {
            this.actualizarEstado(orden, 'entregado');
          },
        },
      ],
    });

    await alert.present();
  }

  actualizarEstado(orden: Orden, nuevoEstado: string) {
    this.apiService.actualizarEstadoOrden(orden.id, nuevoEstado).subscribe({
      next: () => {
        orden.estado = nuevoEstado as any;
        this.mostrarToast(`✅ Comanda #${orden.id} marcada como ${nuevoEstado}`, 'success');
        this.cargarOrdenes(null, true);
      },
      error: (err) => {
        const msg = err.error?.mensaje || 'Error al actualizar comanda';
        this.mostrarToast(`❌ ${msg}`, 'danger');
      },
    });
  }

  private async mostrarToast(mensaje: string, color: string) {
    const toast = await this.toastCtrl.create({
      message: mensaje,
      duration: 2500,
      position: 'bottom',
      color: color,
    });
    await toast.present();
  }
}
