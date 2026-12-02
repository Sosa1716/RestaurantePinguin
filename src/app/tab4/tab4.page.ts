import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertController, LoadingController, ToastController } from '@ionic/angular';
import { Subscription, firstValueFrom } from 'rxjs';
import { Mesa, Orden, PagoRequest, User } from '../models/restaurant.models';
import { ApiService } from '../services/api.service';
import { CartService } from '../services/cart.service';

@Component({
  selector: 'app-tab4',
  templateUrl: 'tab4.page.html',
  styleUrls: ['tab4.page.scss'],
  standalone: false,
})
export class Tab4Page implements OnInit, OnDestroy {
  public currentUser: User | null = null;
  public apiUrl = '';
  public isConnected = true;
  public testingConnection = false;

  // Cobro de mesas
  public mesasOcupadas: Mesa[] = [];
  public ordenesActivas: Orden[] = [];
  public selectedMesaId: number | null = null;

  // Acumulación de todas las órdenes de la mesa seleccionada
  public ordenesDeMesa: Orden[] = [];
  public totalMesa = 0;
  public todasEntregadas = true;
  public metodoPago: 'efectivo' | 'tarjeta' = 'efectivo';
  public loadingCobro = false;
  public meseroAsignadoNombre = '';
  public puedeCobrarMesa = true;
  private dataChangeSub: Subscription | null = null;

  constructor(
    public apiService: ApiService,
    private cartService: CartService,
    private router: Router,
    private route: ActivatedRoute,
    private toastCtrl: ToastController,
    private alertCtrl: AlertController,
    private loadingCtrl: LoadingController,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.apiUrl = this.apiService.getApiUrl();

    this.apiService.currentUser$.subscribe((u) => {
      this.currentUser = u;
    });

    this.apiService.serverConnected$.subscribe((c) => {
      this.isConnected = c;
    });

    this.dataChangeSub = this.apiService.dataChanged$.subscribe(() => {
      if (this.apiService.isAuth() && !this.loadingCobro) {
        this.cargarDatosParaCobro(true);
      }
    });

    // Detectar si venimos redirigidos para cobrar una mesa específica
    this.route.queryParams.subscribe((params) => {
      if (params['mesaId']) {
        this.selectedMesaId = Number(params['mesaId']);
        this.actualizarOrdenSeleccionada();
      }
    });
  }

  ngOnDestroy() {
    this.dataChangeSub?.unsubscribe();
  }

  ionViewWillEnter() {
    this.apiUrl = this.apiService.getApiUrl();
    const queryMesaId = this.route.snapshot.queryParams['mesaId'];
    if (queryMesaId) {
      this.selectedMesaId = Number(queryMesaId);
    }
    this.cargarDatosParaCobro(true);
  }

  async probarConexion() {
    this.testingConnection = true;
    const loading = await this.loadingCtrl.create({
      message: 'Probando conexión con Laravel...',
      duration: 5000,
      spinner: 'bubbles',
    });
    await loading.present();

    this.apiService.probarConexion().subscribe({
      next: async (ok) => {
        await loading.dismiss();
        this.testingConnection = false;
        if (ok) {
          this.mostrarToast('✅ Conexión exitosa con Laravel API', 'success');
        } else {
          this.mostrarToast('❌ No se pudo conectar al servidor', 'danger');
        }
      },
      error: async () => {
        await loading.dismiss();
        this.testingConnection = false;
        this.mostrarToast('❌ Error al intentar conectar con el servidor', 'danger');
      },
    });
  }

  guardarApiUrl() {
    if (!this.apiUrl || this.apiUrl.trim() === '') {
      this.mostrarToast('Ingresa una URL válida', 'warning');
      return;
    }
    this.apiService.setApiUrl(this.apiUrl);
    this.mostrarToast('URL actualizada. Probando nueva conexión...', 'primary');
    this.probarConexion();
  }

  restablecerApiUrl() {
    this.apiService.resetApiUrl();
    this.apiUrl = this.apiService.getApiUrl();
    this.mostrarToast('URL restablecida a por defecto', 'medium');
    this.probarConexion();
  }

  cargarDatosParaCobro(forceRefresh = false) {
    if (!this.apiService.isAuth()) return;

    this.apiService.getMesas(forceRefresh).subscribe({
      next: (mesas) => {
        this.ngZone.run(() => {
          this.mesasOcupadas = (mesas || []).filter((m) => m.estado === 'ocupada');
          this.actualizarOrdenSeleccionada();
          this.cdr.detectChanges();
        });
      },
      error: () => {},
    });

    this.apiService.getOrdenes(forceRefresh).subscribe({
      next: (ordenes) => {
        this.ngZone.run(() => {
          this.ordenesActivas = (ordenes || []).filter((o) =>
            ['pendiente', 'preparando', 'listo', 'entregado'].includes(o.estado)
          );
          this.actualizarOrdenSeleccionada();
          this.cdr.detectChanges();
        });
      },
      error: () => {},
    });
  }

  onMesaCobroChange(mesaId: any) {
    this.selectedMesaId = Number(mesaId);
    this.actualizarOrdenSeleccionada();
  }

  actualizarOrdenSeleccionada() {
    if (!this.selectedMesaId) {
      this.ordenesDeMesa = [];
      this.totalMesa = 0;
      this.todasEntregadas = true;
      this.meseroAsignadoNombre = '';
      this.puedeCobrarMesa = true;
      return;
    }

    // Filtrar TODAS las órdenes activas de esta mesa (acumula rondas/pedidos adicionales)
    this.ordenesDeMesa = this.ordenesActivas.filter((o) => o.mesa_id === this.selectedMesaId);

    // Calcular el precio total acumulado de la mesa sumando todas sus comandas
    this.totalMesa = this.ordenesDeMesa.reduce((acc, o) => {
      const sub = typeof o.total === 'string' ? parseFloat(o.total) : Number(o.total);
      return acc + (isNaN(sub) ? 0 : sub);
    }, 0);

    // Verificar si todas las órdenes ya fueron entregadas
    this.todasEntregadas =
      this.ordenesDeMesa.length > 0 &&
      this.ordenesDeMesa.every((o) => o.estado === 'entregado');

    // Validar que solo el mesero que tomó la orden pueda cobrar (o un admin)
    if (this.ordenesDeMesa.length > 0) {
      const dueno = this.ordenesDeMesa[0];
      this.meseroAsignadoNombre = dueno.user?.nombre || 'Otro mesero';
      const rol = this.currentUser?.rol?.toLowerCase();
      const esAdmin = rol === 'admin' || rol === 'administrador';
      this.puedeCobrarMesa =
        esAdmin ||
        (!!this.currentUser && this.ordenesDeMesa.every((o) => o.user_id === this.currentUser?.id));
    } else {
      this.meseroAsignadoNombre = '';
      this.puedeCobrarMesa = true;
    }
  }

  getMeseroEtiquetaSelect(mesaId: number): string {
    const ordenes = this.ordenesActivas.filter((o) => o.mesa_id === mesaId);
    if (ordenes.length === 0) return '';
    const dueno = ordenes[0];
    if (this.currentUser && dueno.user_id === this.currentUser.id) {
      return '· Tu mesa';
    }
    return `· Atiende: ${dueno.user?.nombre || 'Otro mesero'}`;
  }

  getMesaNumero(): number | string {
    if (!this.selectedMesaId) return '';
    const mesa = this.mesasOcupadas.find((m) => m.id === this.selectedMesaId);
    if (mesa) return mesa.numero;
    if (this.ordenesDeMesa.length > 0 && this.ordenesDeMesa[0].mesa?.numero) {
      return this.ordenesDeMesa[0].mesa.numero;
    }
    return this.selectedMesaId;
  }

  get ordenesPendientesDeEntrega(): Orden[] {
    return this.ordenesDeMesa.filter((o) => o.estado !== 'entregado');
  }

  async marcarComoEntregadoRapido() {
    if (!this.puedeCobrarMesa) {
      this.mostrarToast(
        `Solo ${this.meseroAsignadoNombre} puede gestionar y cobrar esta mesa`,
        'danger'
      );
      return;
    }
    const pendientes = this.ordenesPendientesDeEntrega;
    if (pendientes.length === 0) return;

    const loading = await this.loadingCtrl.create({
      message: 'Marcando comanda(s) como entregada(s)...',
      spinner: 'bubbles',
    });
    await loading.present();

    try {
      for (const orden of pendientes) {
        await firstValueFrom(this.apiService.actualizarEstadoOrden(orden.id, 'entregado'));
        orden.estado = 'entregado';
      }
      this.todasEntregadas = true;
      await loading.dismiss();
      this.mostrarToast(
        `✅ ${pendientes.length} comanda(s) marcada(s) como entregada(s). ¡Mesa lista para cobrar!`,
        'success'
      );
      this.cargarDatosParaCobro(true);
    } catch (err: any) {
      await loading.dismiss();
      const msg = err.error?.mensaje || err.error?.message || 'Error al actualizar comanda';
      this.mostrarToast(`❌ ${msg}`, 'danger');
    }
  }

  async procesarCobro() {
    if (this.loadingCobro) return;
    if (!this.selectedMesaId || this.ordenesDeMesa.length === 0) {
      this.mostrarToast('Selecciona una mesa con orden activa para cobrar', 'warning');
      return;
    }
    if (!this.puedeCobrarMesa) {
      this.mostrarToast(
        `No autorizado: solo ${this.meseroAsignadoNombre} puede cobrar esta mesa`,
        'danger'
      );
      return;
    }

    // Verificar si hay órdenes que aún no han sido entregadas
    const pendientes = this.ordenesPendientesDeEntrega;
    if (pendientes.length > 0) {
      const ids = pendientes.map((o) => `#${o.id}`).join(', ');
      const alert = await this.alertCtrl.create({
        header: 'Comandas no entregadas',
        message: `La(s) comanda(s) ${ids} aún no está(n) marcada(s) como entregada(s). Por reglas del restaurante deben estar servidas antes de cobrar. ¿Deseas marcarlas como entregadas ahora?`,
        buttons: [
          { text: 'Cancelar', role: 'cancel' },
          {
            text: 'Marcar Entregadas y Continuar',
            handler: async () => {
              await this.marcarComoEntregadoRapido();
            },
          },
        ],
      });
      await alert.present();
      return;
    }

    const mesaNum = this.getMesaNumero();
    const cantComandas = this.ordenesDeMesa.length;
    const idsStr = this.ordenesDeMesa.map((o) => `#${o.id}`).join(', ');

    const alert = await this.alertCtrl.create({
      header: `Cobrar Mesa #${mesaNum}`,
      subHeader: `${cantComandas} comanda(s) activa(s) (${idsStr})`,
      message: `Total a cobrar de la mesa: $${this.totalMesa.toFixed(2)}\nMétodo: ${this.metodoPago.toUpperCase()}\n\nSe cobrarán todas las comandas de esta mesa y quedará liberada automáticamente.`,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Confirmar Cobro Total',
          handler: () => {
            this.enviarPago();
          },
        },
      ],
    });

    await alert.present();
  }

  private async enviarPago() {
    if (this.loadingCobro || !this.selectedMesaId || this.ordenesDeMesa.length === 0 || !this.puedeCobrarMesa) return;

    this.loadingCobro = true;
    const paidMesaId = this.selectedMesaId;
    const mesaNum = this.getMesaNumero();
    const totalCobrado = this.totalMesa;
    const ordenesACobrar = [...this.ordenesDeMesa];
    const cantComandas = ordenesACobrar.length;

    const loading = await this.loadingCtrl.create({
      message: `Registrando cobro total de Mesa #${mesaNum} (${cantComandas} comandas)...`,
      spinner: 'bubbles',
    });
    await loading.present();

    try {
      // Registrar cobro secuencialmente para CADA orden activa de esta mesa
      for (const orden of ordenesACobrar) {
        const pagoData: PagoRequest = {
          orden_id: orden.id,
          metodo: this.metodoPago,
        };
        await firstValueFrom(this.apiService.registrarPago(pagoData));
      }

      // Actualización inmediata del estado local antes de revalidar con servidor
      const paidIds = new Set(ordenesACobrar.map((o) => o.id));
      this.mesasOcupadas = this.mesasOcupadas.filter((m) => m.id !== paidMesaId);
      this.ordenesActivas = this.ordenesActivas.filter((o) => !paidIds.has(o.id));
      this.selectedMesaId = null;
      this.ordenesDeMesa = [];
      this.totalMesa = 0;

      if (this.cartService.getMesa()?.id === paidMesaId) {
        this.cartService.resetAll();
      }

      // Limpiar query param ?mesaId para evitar re-selección al volver a entrar
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: {},
        replaceUrl: true,
      });

      await loading.dismiss();
      this.loadingCobro = false;
      this.mostrarToast(
        `💳 ¡Cobro total registrado ($${totalCobrado.toFixed(2)})! Mesa #${mesaNum} liberada.`,
        'success'
      );
      this.cargarDatosParaCobro(true);
    } catch (err: any) {
      await loading.dismiss();
      this.loadingCobro = false;
      const msg =
        err.error?.errors?.orden_id?.[0] ||
        err.error?.errors?.metodo?.[0] ||
        err.error?.mensaje ||
        err.error?.message ||
        'Error al procesar el cobro';
      this.mostrarToast(`❌ ${msg}`, 'danger');
      this.cargarDatosParaCobro(true);
    }
  }

  async confirmarCerrarSesion() {
    (document.activeElement as HTMLElement)?.blur();
    const alert = await this.alertCtrl.create({
      header: 'Cerrar Sesión',
      message: '¿Estás seguro que deseas salir del comandero móvil?',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Salir',
          role: 'destructive',
          handler: () => {
            this.apiService.logout().subscribe(() => {
              this.mostrarToast('Sesión cerrada correctamente', 'medium');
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
      duration: 3500,
      position: 'bottom',
      color: color,
    });
    await toast.present();
  }
}
