import { ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ActionSheetController, AlertController, ToastController } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { Mesa, Orden, User } from '../models/restaurant.models';
import { ApiService } from '../services/api.service';
import { CartService } from '../services/cart.service';
import { NotificationService } from '../services/notification.service';

@Component({
  selector: 'app-tab1',
  templateUrl: 'tab1.page.html',
  styleUrls: ['tab1.page.scss'],
  standalone: false,
})
export class Tab1Page implements OnInit, OnDestroy {
  public mesas: Mesa[] = [];
  public ordenes: Orden[] = [];
  public filtro: 'todas' | 'disponibles' | 'ocupadas' = 'todas';
  public loading = false;
  public errorMessage: string | null = null;
  public currentUser: User | null = null;
  public isConnected = true;
  private pollingInterval: any = null;
  private hasLoadedOnce = false;
  private dataChangeSub: Subscription | null = null;

  constructor(
    public apiService: ApiService,
    private cartService: CartService,
    private notificationService: NotificationService,
    private router: Router,
    private actionSheetCtrl: ActionSheetController,
    private alertCtrl: AlertController,
    private toastCtrl: ToastController,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.apiService.currentUser$.subscribe((u) => (this.currentUser = u));
    this.apiService.serverConnected$.subscribe((c) => (this.isConnected = c));
    this.dataChangeSub = this.apiService.dataChanged$.subscribe(() => {
      if (this.apiService.isAuth()) {
        this.cargarMesas(undefined, true, true);
      }
    });
    if (this.apiService.isAuth() && !this.hasLoadedOnce) {
      // Reutiliza preloadData() si ya está en vuelo para evitar doble petición tras el login
      this.cargarMesas(undefined, false);
    }
    this.notificationService.solicitarPermisoSiCorresponde();
  }

  ionViewWillEnter() {
    this.cargarMesas(undefined, this.hasLoadedOnce || this.mesas.length === 0);
    this.startPolling();
  }

  ionViewWillLeave() {
    this.stopPolling();
  }

  ngOnDestroy() {
    this.stopPolling();
    this.dataChangeSub?.unsubscribe();
  }

  private startPolling() {
    this.stopPolling();
    this.pollingInterval = setInterval(() => {
      if (this.apiService.isAuth() && !this.loading) {
        this.cargarMesas(undefined, true, true);
      }
    }, 15000);
  }

  private stopPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  public cargarMesas(event?: any, forceRefresh = false, silent = false) {
    if (!this.apiService.isAuth()) {
      if (event) event.target.complete();
      this.router.navigate(['/login']);
      return;
    }

    if (this.loading && !event) return;

    const shouldForce = forceRefresh || !!event || this.mesas.length === 0;
    if (!silent && this.mesas.length === 0) {
      this.loading = true;
    }
    this.errorMessage = null;

    // Cargar mesas y órdenes de forma independiente para mostrar las mesas al instante
    this.apiService.getMesas(shouldForce).subscribe({
      next: (mesas) => {
        this.ngZone.run(() => {
          this.hasLoadedOnce = true;
          this.mesas = mesas || [];
          this.loading = false;
          this.cdr.detectChanges();
          if (event) event.target.complete();
        });
      },
      error: (err) => {
        this.ngZone.run(() => {
          this.loading = false;
          if (err.status !== 401 && !silent && this.mesas.length === 0) {
            this.errorMessage =
              err.name === 'TimeoutError'
                ? 'El servidor tardó demasiado en responder. Si estaba suspendido, intenta de nuevo.'
                : 'No se pudieron cargar las mesas desde el servidor. Verifica tu conexión.';
          }
          this.cdr.detectChanges();
          if (event) event.target.complete();
        });
      },
    });

    this.apiService.getOrdenes(shouldForce).subscribe({
      next: (ordenes) => {
        this.ngZone.run(() => {
          this.ordenes = (ordenes || []).filter((o) =>
            ['pendiente', 'preparando', 'listo', 'entregado'].includes(o.estado)
          );
          this.cdr.detectChanges();
        });
      },
      error: () => {},
    });
  }

  get mesasFiltradas(): Mesa[] {
    if (this.filtro === 'disponibles') {
      return this.mesas.filter((m) => m.estado === 'disponible');
    }
    if (this.filtro === 'ocupadas') {
      return this.mesas.filter((m) => m.estado === 'ocupada');
    }
    return this.mesas;
  }

  get totalDisponibles(): number {
    return this.mesas.filter((m) => m.estado === 'disponible').length;
  }

  get totalOcupadas(): number {
    return this.mesas.filter((m) => m.estado === 'ocupada').length;
  }

  public getOrdenesMesa(mesaId: number): Orden[] {
    return this.ordenes.filter((o) => o.mesa_id === mesaId);
  }

  public getTotalMesa(mesaId: number): number {
    return this.getOrdenesMesa(mesaId).reduce((sum, o) => {
      const val = typeof o.total === 'string' ? parseFloat(o.total) : Number(o.total);
      return sum + (isNaN(val) ? 0 : val);
    }, 0);
  }

  async onMesaClick(mesa: Mesa) {
    (document.activeElement as HTMLElement)?.blur();
    if (mesa.estado === 'disponible') {
      await this.pedirCantidadPersonas(mesa);
    } else {
      await this.mostrarOpcionesMesaOcupada(mesa);
    }
  }

  async pedirCantidadPersonas(mesa: Mesa) {
    const maxOpciones = Math.max(4, Math.min(mesa.capacidad || 4, 8));
    const defaultPersonas = mesa.capacidad >= 2 ? 2 : 1;

    const inputs = Array.from({ length: maxOpciones }, (_, idx) => {
      const n = idx + 1;
      return {
        name: 'personas',
        type: 'radio' as const,
        label: n === 1 ? '1 persona' : `${n} personas`,
        value: n,
        checked: n === defaultPersonas,
      };
    });

    const alert = await this.alertCtrl.create({
      header: `Mesa #${mesa.numero}`,
      subHeader: '¿Cuántas personas van a ordenar?',
      inputs,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Tomar Orden',
          handler: (cantidad: number) => {
            const numPersonas = cantidad || defaultPersonas;
            this.iniciarComanda(mesa, numPersonas);
          },
        },
      ],
    });

    await alert.present();
  }

  iniciarComanda(mesa: Mesa, numPersonas = 1) {
    this.cartService.setMesa(mesa);
    this.cartService.setComensales(numPersonas);
    this.cartService.setComensalActivo(1);
    const labelPersonas = numPersonas === 1 ? '1 persona' : `${numPersonas} personas`;
    this.mostrarToast(`Mesa #${mesa.numero} (${labelPersonas}) lista para ordenar`, 'primary');
    this.router.navigate(['/tabs/tab2']);
  }

  public getResponsableMesa(mesaId: number): { userId: number | null; nombre: string } {
    const ordenesMesa = this.getOrdenesMesa(mesaId);
    if (ordenesMesa.length === 0) {
      return { userId: null, nombre: '' };
    }
    const ordenPrincipal = ordenesMesa[0];
    return {
      userId: ordenPrincipal.user_id ?? null,
      nombre: ordenPrincipal.user?.nombre || 'Otro mesero',
    };
  }

  public puedeCobrarMesa(mesaId: number): boolean {
    const rol = this.currentUser?.rol?.toLowerCase();
    if (rol === 'admin' || rol === 'administrador') return true;
    const ordenesMesa = this.getOrdenesMesa(mesaId);
    if (ordenesMesa.length === 0 || !this.currentUser) return false;
    return ordenesMesa.every((o) => o.user_id === this.currentUser?.id);
  }

  private async mostrarOpcionesMesaOcupada(mesa: Mesa) {
    const ordenesMesa = this.getOrdenesMesa(mesa.id);
    const totalMesa = this.getTotalMesa(mesa.id);
    const cantComandas = ordenesMesa.length;
    const responsable = this.getResponsableMesa(mesa.id);
    const puedeCobrar = this.puedeCobrarMesa(mesa.id);

    const subheaderTexto =
      cantComandas > 0
        ? `Atiende: ${responsable.nombre} · Consumo: $${totalMesa.toFixed(2)} (${cantComandas} comanda${cantComandas > 1 ? 's' : ''})`
        : `Capacidad: ${mesa.capacidad} comensales`;

    const actionSheet = await this.actionSheetCtrl.create({
      header: `Mesa #${mesa.numero} (Ocupada)`,
      subHeader: subheaderTexto,
      buttons: [
        {
          text: '➕ Agregar más platillos a esta mesa',
          icon: 'fast-food-outline',
          handler: () => {
            this.pedirCantidadPersonas(mesa);
          },
        },
        {
          text: '👀 Ver comanda(s) en Cocina',
          icon: 'flame-outline',
          handler: () => {
            this.router.navigate(['/tabs/tab3']);
          },
        },
        {
          text: puedeCobrar
            ? `💳 Cobrar cuenta total ($${totalMesa.toFixed(2)})`
            : `🔒 Cobro exclusivo de ${responsable.nombre}`,
          icon: puedeCobrar ? 'card-outline' : 'lock-closed-outline',
          handler: () => {
            if (!puedeCobrar) {
              this.mostrarToast(
                `Solo ${responsable.nombre} puede cobrar esta mesa`,
                'danger'
              );
              return;
            }
            this.router.navigate(['/tabs/tab4'], { queryParams: { mesaId: mesa.id } });
          },
        },
        {
          text: 'Cancelar',
          icon: 'close-outline',
          role: 'cancel',
        },
      ],
    });

    await actionSheet.present();
  }

  private async mostrarToast(mensaje: string, color: string) {
    const toast = await this.toastCtrl.create({
      message: mensaje,
      duration: 2200,
      position: 'bottom',
      color: color,
    });
    await toast.present();
  }
}
