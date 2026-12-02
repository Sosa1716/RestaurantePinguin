import { ChangeDetectorRef, Component, NgZone, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, IonModal, LoadingController, ToastController } from '@ionic/angular';
import { CartItem, Categoria, Mesa, Orden, Platillo } from '../models/restaurant.models';
import { ApiService } from '../services/api.service';
import { CartService } from '../services/cart.service';

@Component({
  selector: 'app-tab2',
  templateUrl: 'tab2.page.html',
  styleUrls: ['tab2.page.scss'],
  standalone: false,
})
export class Tab2Page implements OnInit {
  @ViewChild('reviewModal') reviewModal!: IonModal;

  public platillos: Platillo[] = [];
  public categorias: Categoria[] = [];
  public mesas: Mesa[] = [];
  public categoriaSeleccionadaId: number | 'todas' = 'todas';
  public searchTerm = '';
  public mesaSeleccionada: Mesa | null = null;
  public totalComensales = 1;
  public comensalActivo = 1;
  public cartItems: CartItem[] = [];
  public isReviewModalOpen = false;
  public loadingMenu = false;
  public sendingOrder = false;
  public errorMessage: string | null = null;
  private hasLoadedOnce = false;

  // Seguimiento de consumo previo de la mesa si ya está ocupada
  public ordenesMesaPrevias: Orden[] = [];
  public totalMesaPrevia = 0;

  constructor(
    private apiService: ApiService,
    public cartService: CartService,
    private router: Router,
    private alertCtrl: AlertController,
    private loadingCtrl: LoadingController,
    private toastCtrl: ToastController,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit() {
    // Mostrar catálogo en caché al instante mientras se revalida con el servidor
    const cachedCats = this.apiService.getCachedCategorias();
    const cachedDishes = this.apiService.getCachedPlatillos();
    if (cachedCats.length > 0) this.categorias = cachedCats;
    if (cachedDishes.length > 0) this.platillos = cachedDishes;

    this.cartService.mesa$.subscribe((m) => {
      this.mesaSeleccionada = m;
      this.cargarConsumoPrevioMesa();
    });
    this.cartService.comensales$.subscribe((c) => (this.totalComensales = c));
    this.cartService.comensalActivo$.subscribe((a) => (this.comensalActivo = a));
    this.cartService.items$.subscribe((items) => (this.cartItems = items));

    if (this.apiService.isAuth() && !this.hasLoadedOnce) {
      this.cargarDatos(false);
    }
  }

  ionViewWillEnter() {
    const needsFresh = !this.hasLoadedOnce || this.platillos.length === 0 || this.mesas.length === 0;
    this.cargarDatos(needsFresh);
    this.cargarConsumoPrevioMesa();
  }

  get listaComensales(): number[] {
    return Array.from({ length: this.totalComensales }, (_, i) => i + 1);
  }

  seleccionarComensal(num: number) {
    this.cartService.setComensalActivo(num);
  }

  agregarOtroComensal() {
    const nuevoTotal = this.totalComensales + 1;
    this.cartService.setComensales(nuevoTotal);
    this.cartService.setComensalActivo(nuevoTotal);
  }

  async cambiarPersonasPrompt() {
    (document.activeElement as HTMLElement)?.blur();
    const maxOpciones = Math.max(6, this.mesaSeleccionada?.capacidad || 4, this.totalComensales);
    const inputs = Array.from({ length: maxOpciones }, (_, idx) => {
      const n = idx + 1;
      return {
        name: 'personas',
        type: 'radio' as const,
        label: n === 1 ? '1 persona' : `${n} personas`,
        value: n,
        checked: n === this.totalComensales,
      };
    });

    const alert = await this.alertCtrl.create({
      header: 'Cantidad de Personas',
      subHeader: this.mesaSeleccionada ? `Mesa #${this.mesaSeleccionada.numero}` : 'Comanda actual',
      inputs,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Aplicar',
          handler: (cantidad: number) => {
            if (cantidad) {
              this.cartService.setComensales(cantidad);
              this.mostrarToast(
                cantidad === 1 ? 'Asignado para 1 persona' : `Asignado para ${cantidad} personas`,
                'primary'
              );
            }
          },
        },
      ],
    });

    await alert.present();
  }

  public cargarConsumoPrevioMesa() {
    if (!this.mesaSeleccionada) {
      this.ordenesMesaPrevias = [];
      this.totalMesaPrevia = 0;
      return;
    }

    this.apiService.getOrdenes().subscribe({
      next: (ordenes) => {
        this.ordenesMesaPrevias = (ordenes || []).filter(
          (o) =>
            o.mesa_id === this.mesaSeleccionada?.id &&
            ['pendiente', 'preparando', 'listo', 'entregado'].includes(o.estado)
        );
        this.totalMesaPrevia = this.ordenesMesaPrevias.reduce((acc, o) => {
          const val = typeof o.total === 'string' ? parseFloat(o.total) : Number(o.total);
          return acc + (isNaN(val) ? 0 : val);
        }, 0);
      },
      error: () => {},
    });
  }

  public cargarDatos(forceRefresh = false) {
    if (!this.apiService.getToken()) return;
    if (this.loadingMenu && !forceRefresh) return;

    // Solo mostrar spinner si aún no hay platillos visibles en pantalla
    if (this.platillos.length === 0) {
      this.loadingMenu = true;
    }
    this.errorMessage = null;

    this.apiService.getCategorias(forceRefresh).subscribe({
      next: (cats) => {
        this.ngZone.run(() => {
          this.categorias = cats || [];
          this.cdr.detectChanges();
        });
      },
      error: () => {},
    });

    this.apiService.getPlatillos(forceRefresh).subscribe({
      next: (dishes) => {
        this.ngZone.run(() => {
          this.hasLoadedOnce = true;
          this.platillos = dishes || [];
          this.loadingMenu = false;
          this.cdr.detectChanges();
        });
      },
      error: (err) => {
        this.ngZone.run(() => {
          this.loadingMenu = false;
          if (err.status !== 401 && this.platillos.length === 0) {
            this.errorMessage =
              err.name === 'TimeoutError'
                ? 'El servidor tardó demasiado en responder. Toca Reintentar.'
                : 'No se pudo cargar el menú. Verifica tu conexión.';
          }
          this.cdr.detectChanges();
        });
      },
    });

    this.apiService.getMesas(forceRefresh).subscribe({
      next: (mesas) => {
        this.ngZone.run(() => {
          this.mesas = mesas || [];
          if (this.mesaSeleccionada) {
            const updatedMesa = this.mesas.find((m) => m.id === this.mesaSeleccionada?.id);
            if (updatedMesa) {
              this.mesaSeleccionada = updatedMesa;
              this.cartService.setMesa(updatedMesa);
            }
          }
          this.cdr.detectChanges();
        });
      },
      error: () => {},
    });
  }

  get platillosFiltrados(): Platillo[] {
    return this.platillos.filter((p) => {
      const matchCat =
        this.categoriaSeleccionadaId === 'todas' || p.categoria_id === this.categoriaSeleccionadaId;

      const term = this.searchTerm.toLowerCase().trim();
      const matchSearch =
        !term ||
        p.nombre.toLowerCase().includes(term) ||
        (p.descripcion && p.descripcion.toLowerCase().includes(term));

      return matchCat && matchSearch;
    });
  }

  seleccionarCategoria(id: number | 'todas') {
    this.categoriaSeleccionadaId = id;
  }

  async cambiarMesaPrompt() {
    (document.activeElement as HTMLElement)?.blur();
    const inputs = this.mesas.map((m) => ({
      name: 'mesa',
      type: 'radio' as const,
      label: `Mesa #${m.numero} (${m.capacidad} pers) - ${m.estado}`,
      value: m,
      checked: this.mesaSeleccionada?.id === m.id,
    }));

    const alert = await this.alertCtrl.create({
      header: 'Seleccionar Mesa',
      inputs: inputs,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Siguiente',
          handler: (selectedMesa: Mesa) => {
            if (selectedMesa) {
              this.cartService.setMesa(selectedMesa);
              this.cambiarPersonasPrompt();
            }
          },
        },
      ],
    });

    await alert.present();
  }

  getCantidadEnCart(platilloId: number): number {
    const item = this.cartItems.find(
      (i) => i.platillo.id === platilloId && i.comensal === this.comensalActivo
    );
    return item ? item.cantidad : 0;
  }

  getNotasEnCart(platilloId: number): string {
    const item = this.cartItems.find(
      (i) => i.platillo.id === platilloId && i.comensal === this.comensalActivo
    );
    return item ? item.notas : '';
  }

  agregarPlatillo(platillo: Platillo) {
    if (!this.mesaSeleccionada) {
      this.mostrarAlertaSeleccionarMesa(platillo);
      return;
    }
    this.cartService.addItem(platillo, 1, '', this.comensalActivo);
  }

  quitarPlatillo(platilloId: number) {
    this.cartService.decrementCantidad(platilloId, this.comensalActivo);
  }

  async abrirModalNotas(platillo: Platillo) {
    (document.activeElement as HTMLElement)?.blur();
    const notasActuales = this.getNotasEnCart(platillo.id);
    const personaLabel = this.totalComensales > 1 ? ` (Persona ${this.comensalActivo})` : '';

    const alert = await this.alertCtrl.create({
      header: `Notas para ${platillo.nombre}${personaLabel}`,
      message: 'Especifica detalles de preparación (ej. sin cebolla, término medio, etc.)',
      inputs: [
        {
          name: 'notas',
          type: 'textarea',
          placeholder: 'Escribe las notas de cocina aquí...',
          value: notasActuales,
        },
      ],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Guardar Nota',
          handler: (data) => {
            if (this.getCantidadEnCart(platillo.id) === 0) {
              this.cartService.addItem(platillo, 1, data.notas || '', this.comensalActivo);
            } else {
              this.cartService.setNotas(platillo.id, data.notas || '', this.comensalActivo);
            }
            this.mostrarToast('Nota guardada para la comanda', 'secondary');
          },
        },
      ],
    });

    await alert.present();
  }

  private async mostrarAlertaSeleccionarMesa(platilloPendiente?: Platillo) {
    (document.activeElement as HTMLElement)?.blur();
    const alert = await this.alertCtrl.create({
      header: '¡Falta la Mesa!',
      message: 'Por favor asigna la mesa antes de agregar platillos a la comanda.',
      buttons: [
        { text: 'Elegir después', role: 'cancel' },
        {
          text: 'Elegir Mesa',
          handler: () => {
            this.cambiarMesaPrompt().then(() => {
              if (platilloPendiente && this.mesaSeleccionada) {
                this.cartService.addItem(platilloPendiente, 1, '', this.comensalActivo);
              }
            });
          },
        },
      ],
    });
    await alert.present();
  }

  abrirResumenComanda() {
    if (!this.mesaSeleccionada) {
      this.mostrarAlertaSeleccionarMesa();
      return;
    }
    if (this.cartItems.length === 0) {
      this.mostrarToast('La comanda está vacía. Agrega al menos un platillo.', 'warning');
      return;
    }
    this.cargarConsumoPrevioMesa();
    this.isReviewModalOpen = true;
  }

  cerrarResumenComanda() {
    if (this.reviewModal) {
      this.reviewModal.dismiss();
    } else {
      this.isReviewModalOpen = false;
    }
  }

  async enviarComandaACocina() {
    const payload = this.cartService.prepareOrderPayload();
    if (!payload) {
      this.mostrarToast('No se puede enviar la comanda. Revisa la mesa y los platillos.', 'warning');
      return;
    }

    (document.activeElement as HTMLElement)?.blur();
    this.sendingOrder = true;
    const loading = await this.loadingCtrl.create({
      message: 'Enviando comanda a Cocina...',
      spinner: 'bubbles',
    });
    await loading.present();

    const montoNuevo = this.cartService.getTotal();
    const previoMesa = this.totalMesaPrevia;

    this.apiService.crearOrden(payload).subscribe({
      next: async (res) => {
        await loading.dismiss();
        this.sendingOrder = false;

        await this.reviewModal?.dismiss();
        this.isReviewModalOpen = false;

        const ordenId = res.orden ? res.orden.id : '';
        const mesaNum = this.mesaSeleccionada ? this.mesaSeleccionada.numero : '';

        this.cartService.clear();

        await this.mostrarAlertaExito(ordenId, mesaNum, montoNuevo, previoMesa);

        this.router.navigate(['/tabs/tab3']);
      },
      error: async (err) => {
        await loading.dismiss();
        this.sendingOrder = false;
        const msg =
          err.error?.mensaje ||
          err.error?.message ||
          'Error al enviar la comanda al servidor Laravel';
        this.mostrarToast(`❌ ${msg}`, 'danger');
      },
    });
  }

  private async mostrarAlertaExito(
    ordenId: number | string,
    mesaNum: number | string,
    nuevoTotal: number,
    previoMesa: number
  ) {
    const totalAcumulado = previoMesa + nuevoTotal;
    const msg =
      previoMesa > 0
        ? `Se agregó la comanda #${ordenId} ($${nuevoTotal.toFixed(2)}) a la Mesa #${mesaNum}. El total acumulado de la mesa ahora es de $${totalAcumulado.toFixed(2)}.`
        : `La orden para la Mesa #${mesaNum} ($${nuevoTotal.toFixed(2)}) se registró correctamente y Cocina ya la tiene en pantalla.`;

    const alert = await this.alertCtrl.create({
      header: '¡Comanda Enviada!',
      subHeader: `Orden #${ordenId} enviada a Cocina`,
      message: msg,
      buttons: ['Ver en Cocina'],
    });
    await alert.present();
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
