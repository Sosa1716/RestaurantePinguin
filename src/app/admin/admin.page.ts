import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular';
import { forkJoin } from 'rxjs';
import { ApiService } from '../services/api.service';
import { Mesa, Orden, User } from '../models/restaurant.models';

@Component({
  selector: 'app-admin',
  templateUrl: './admin.page.html',
  styleUrls: ['./admin.page.scss'],
  standalone: false,
})
export class AdminPage implements OnInit, OnDestroy {
  public currentUser: User | null = null;
  public mesas: Mesa[] = [];
  public ordenes: Orden[] = [];
  public loading = true;
  public ultimoSync = '';
  public vistaActual: 'resumen' | 'mesas' | 'ordenes' | 'ventas' = 'resumen';

  private pollingInterval: any = null;

  constructor(
    private apiService: ApiService,
    private router: Router,
    private toastCtrl: ToastController,
    private alertCtrl: AlertController,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.apiService.currentUser$.subscribe((u) => (this.currentUser = u));
  }

  ionViewWillEnter() {
    this.cargarDatos(true);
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
    this.pollingInterval = setInterval(() => this.cargarDatos(false), 10000);
  }

  stopPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  cargarDatos(showLoader = false) {
    if (showLoader) this.loading = true;

    forkJoin([
      this.apiService.getMesas(true),
      this.apiService.getOrdenes(),
    ]).subscribe({
      next: ([mesas, ordenes]) => {
        this.ngZone.run(() => {
          this.mesas = mesas;
          this.ordenes = ordenes;
          this.ultimoSync = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          this.loading = false;
          this.cdr.detectChanges();
        });
      },
      error: () => {
        this.ngZone.run(() => {
          this.loading = false;
          this.cdr.detectChanges();
        });
      },
    });
  }

  // --- ESTADÍSTICAS ---
  get mesasDisponibles(): Mesa[] {
    return this.mesas.filter((m) => m.estado === 'disponible');
  }

  get mesasOcupadas(): Mesa[] {
    return this.mesas.filter((m) => m.estado === 'ocupada');
  }

  get ordenesActivas(): Orden[] {
    return this.ordenes.filter((o) =>
      ['pendiente', 'preparando', 'listo'].includes(o.estado)
    );
  }

  get ordenesListas(): Orden[] {
    return this.ordenes.filter((o) => o.estado === 'listo');
  }

  get ordenesEntregadas(): Orden[] {
    return this.ordenes.filter((o) => o.estado === 'entregado');
  }

  get ventasDelDia(): number {
    return this.ordenes
      .filter((o) => o.estado === 'entregado')
      .reduce((sum, o) => sum + Number(o.total), 0);
  }

  get ticketPromedio(): number {
    const entregadas = this.ordenesEntregadas;
    if (entregadas.length === 0) return 0;
    return this.ventasDelDia / entregadas.length;
  }

  get porcentajeOcupacion(): number {
    if (this.mesas.length === 0) return 0;
    return Math.round((this.mesasOcupadas.length / this.mesas.length) * 100);
  }

  // --- ACCIONES ---
  async cambiarEstadoOrden(orden: Orden, nuevoEstado: string) {
    this.apiService.actualizarEstadoOrden(orden.id, nuevoEstado).subscribe({
      next: () => {
        orden.estado = nuevoEstado as any;
        this.mostrarToast(`✅ Orden #${orden.id} → ${nuevoEstado}`, 'success');
        this.cargarDatos();
      },
      error: (err) => {
        this.mostrarToast(`❌ ${err.error?.mensaje || 'Error al actualizar'}`, 'danger');
      },
    });
  }

  irAVistaMesero() {
    (document.activeElement as HTMLElement)?.blur();
    this.router.navigate(['/tabs/tab1']);
  }

  async confirmarCerrarSesion() {
    (document.activeElement as HTMLElement)?.blur();
    const alert = await this.alertCtrl.create({
      header: 'Cerrar Sesión',
      message: '¿Deseas salir del panel de administración?',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Salir',
          role: 'destructive',
          handler: () => {
            this.apiService.logout().subscribe(() => {
              this.router.navigate(['/login']);
            });
          },
        },
      ],
    });
    await alert.present();
  }

  private async mostrarToast(mensaje: string, color: string) {
    const toast = await this.toastCtrl.create({
      message: mensaje,
      duration: 2500,
      position: 'bottom',
      color,
    });
    await toast.present();
  }
}

