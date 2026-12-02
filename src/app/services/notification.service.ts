import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  ActionPerformed,
  PushNotifications,
  PushNotificationSchema,
  Token,
} from '@capacitor/push-notifications';
import { AlertController, ToastController } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { Orden } from '../models/restaurant.models';
import { ApiService } from './api.service';

@Injectable({
  providedIn: 'root',
})
export class NotificationService implements OnDestroy {
  private readonly CHANNEL_ID = 'cocina-pedidos';
  private readonly DECLINED_KEY = 'restaurant_notif_declined';
  private readonly FCM_TOKEN_KEY = 'restaurant_fcm_token';
  private readonly FCM_SENT_FOR_USER_KEY = 'restaurant_fcm_user_id';
  private readonly POLL_MS = 10000;

  private pollingTimer: any = null;
  private authSub: Subscription | null = null;
  private initialized = false;
  private baselineLoaded = false;
  private permissionPromptShown = false;

  // Deduplicación: guarda último estado visto y órdenes ya notificadas en 'listo'
  private lastKnownStates = new Map<number, string>();
  private notifiedReadyOrders = new Set<number>();

  constructor(
    private apiService: ApiService,
    private router: Router,
    private alertCtrl: AlertController,
    private toastCtrl: ToastController,
    private ngZone: NgZone
  ) {}

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.setupNativeListeners();

    this.authSub = this.apiService.isAuthenticated$.subscribe((isAuth) => {
      if (isAuth) {
        this.startMonitoring();
        this.syncExistingFcmTokenIfGranted();
      } else {
        this.unregisterTokenOnLogout();
        this.stopMonitoring();
      }
    });
  }

  private isPushAvailable(): boolean {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.isPluginAvailable('PushNotifications')
    );
  }

  private isLocalAvailable(): boolean {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.isPluginAvailable('LocalNotifications')
    );
  }

  private async setupNativeListeners(): Promise<void> {
    if (this.isLocalAvailable()) {
      try {
        await LocalNotifications.createChannel({
          id: this.CHANNEL_ID,
          name: 'Pedidos de Cocina',
          description: 'Avisos cuando un pedido está listo para servir',
          importance: 4,
          visibility: 0, // PRIVATE: oculta detalles en pantalla bloqueada
          vibration: true,
        });

        await LocalNotifications.addListener(
          'localNotificationActionPerformed',
          (action) => {
            const extra = action.notification?.extra as
              | { ordenId?: number; route?: string }
              | undefined;
            this.navigateToOrder(extra?.ordenId, extra?.route);
          }
        );
      } catch {
        // Ignorar si falla creación de canal local
      }
    }

    if (!this.isPushAvailable()) return;

    try {
      await PushNotifications.createChannel({
        id: this.CHANNEL_ID,
        name: 'Pedidos de Cocina',
        description: 'Notificaciones push de pedidos listos en cocina',
        importance: 4,
        visibility: 0, // PRIVATE: no exponer datos en pantalla bloqueada
        vibration: true,
      });

      await PushNotifications.addListener('registration', (token: Token) => {
        this.handleFcmToken(token.value);
      });

      await PushNotifications.addListener('registrationError', () => {
        // Si falla el registro FCM (ej. sin Google Play Services), el polling en primer plano sigue activo
      });

      await PushNotifications.addListener(
        'pushNotificationReceived',
        (notification: PushNotificationSchema) => {
          this.handleForegroundPush(notification);
        }
      );

      await PushNotifications.addListener(
        'pushNotificationActionPerformed',
        (action: ActionPerformed) => {
          const data = action.notification?.data as
            | { orden_id?: number | string; route?: string }
            | undefined;
          const ordenId = data?.orden_id ? Number(data.orden_id) : undefined;
          this.navigateToOrder(ordenId, data?.route);
        }
      );
    } catch {
      // No bloquear la app si PushNotifications no está disponible
    }
  }

  private handleFcmToken(token: string): void {
    if (!token || !this.apiService.isAuth()) return;

    const currentUserId = String(this.apiService.getCurrentUser()?.id || '');
    const savedToken = localStorage.getItem(this.FCM_TOKEN_KEY);
    const savedUserId = localStorage.getItem(this.FCM_SENT_FOR_USER_KEY);

    // Evitar envíos duplicados si es el mismo token y mismo usuario
    if (savedToken === token && savedUserId === currentUserId) {
      return;
    }

    localStorage.setItem(this.FCM_TOKEN_KEY, token);
    localStorage.setItem(this.FCM_SENT_FOR_USER_KEY, currentUserId);

    this.apiService
      .registrarFcmToken(token, Capacitor.getPlatform())
      .subscribe();
  }

  private async syncExistingFcmTokenIfGranted(): Promise<void> {
    if (!this.isPushAvailable()) return;
    try {
      const status = await PushNotifications.checkPermissions();
      if (status.receive === 'granted') {
        await PushNotifications.register();
      }
    } catch {
      // Ignorar
    }
  }

  private unregisterTokenOnLogout(): void {
    const savedToken = localStorage.getItem(this.FCM_TOKEN_KEY);
    if (savedToken && this.apiService.getToken()) {
      this.apiService.eliminarFcmToken(savedToken).subscribe();
    }
    localStorage.removeItem(this.FCM_SENT_FOR_USER_KEY);
  }

  private async handleForegroundPush(notification: PushNotificationSchema): Promise<void> {
    const data = notification.data as
      | { orden_id?: number | string; mesa_numero?: number | string }
      | undefined;
    const ordenId = data?.orden_id ? Number(data.orden_id) : undefined;

    if (ordenId && this.notifiedReadyOrders.has(ordenId)) {
      return; // Ya notificado por polling o push previo
    }
    if (ordenId) {
      this.notifiedReadyOrders.add(ordenId);
    }

    const title = notification.title || 'Pedido listo en Cocina';
    const body =
      notification.body ||
      (data?.mesa_numero && ordenId
        ? `Mesa #${data.mesa_numero} · Orden #${ordenId} lista para servir`
        : 'Tienes un pedido listo para entregar');

    if (this.isLocalAvailable()) {
      try {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: ordenId ? ordenId % 2147483647 : Date.now() % 2147483647,
              title,
              body,
              channelId: this.CHANNEL_ID,
              extra: { ordenId, route: '/tabs/tab3' },
            },
          ],
        });
        return;
      } catch {
        // Fallback a toast
      }
    }

    this.ngZone.run(() => {
      this.showInAppToast(title, body, ordenId);
    });
  }

  private navigateToOrder(ordenId?: number, route?: string): void {
    this.ngZone.run(() => {
      const targetRoute = route || '/tabs/tab3';
      this.router.navigate([targetRoute], {
        queryParams: {
          filtro: 'listas',
          ...(ordenId ? { ordenId } : {}),
        },
      });
    });
  }

  /**
   * Solicita permiso de notificaciones en Android 13+ en el momento adecuado
   * (después de iniciar sesión), explicando el motivo y respetando el rechazo.
   */
  public async solicitarPermisoSiCorresponde(): Promise<void> {
    if (!this.isPushAvailable() && !this.isLocalAvailable()) return;
    if (this.permissionPromptShown) return;
    if (localStorage.getItem(this.DECLINED_KEY) === 'true') return;

    try {
      const pushStatus = this.isPushAvailable()
        ? await PushNotifications.checkPermissions()
        : null;

      if (pushStatus?.receive === 'granted') {
        await PushNotifications.register();
        return;
      }
      if (pushStatus?.receive === 'denied') {
        localStorage.setItem(this.DECLINED_KEY, 'true');
        return;
      }

      this.permissionPromptShown = true;

      const alert = await this.alertCtrl.create({
        header: 'Avisos de Cocina',
        message:
          'Permite las notificaciones para recibir un aviso cuando Cocina tenga tus pedidos listos para servir, incluso con la app en segundo plano.',
        buttons: [
          {
            text: 'Ahora no',
            role: 'cancel',
            handler: () => {
              localStorage.setItem(this.DECLINED_KEY, 'true');
            },
          },
          {
            text: 'Permitir',
            handler: async () => {
              try {
                if (this.isPushAvailable()) {
                  const res = await PushNotifications.requestPermissions();
                  if (res.receive === 'granted') {
                    await PushNotifications.register();
                  } else {
                    localStorage.setItem(this.DECLINED_KEY, 'true');
                  }
                }
                if (this.isLocalAvailable()) {
                  await LocalNotifications.requestPermissions();
                }
              } catch {
                // Ignorar error de permiso
              }
            },
          },
        ],
      });

      await alert.present();
    } catch {
      // Silencioso en caso de error al consultar permisos
    }
  }

  private startMonitoring(): void {
    this.stopMonitoring();
    this.baselineLoaded = false;
    this.lastKnownStates.clear();
    this.notifiedReadyOrders.clear();

    this.checkKitchenOrders();

    this.pollingTimer = setInterval(() => {
      if (this.apiService.isAuth()) {
        this.checkKitchenOrders();
      }
    }, this.POLL_MS);
  }

  private stopMonitoring(): void {
    if (this.pollingTimer) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }
    this.baselineLoaded = false;
    this.lastKnownStates.clear();
    this.notifiedReadyOrders.clear();
  }

  private checkKitchenOrders(): void {
    if (!this.apiService.getToken()) return;

    this.apiService.getOrdenes().subscribe({
      next: (ordenes) => {
        if (!Array.isArray(ordenes)) return;

        if (!this.baselineLoaded) {
          for (const o of ordenes) {
            this.lastKnownStates.set(o.id, o.estado);
            if (o.estado === 'listo') {
              this.notifiedReadyOrders.add(o.id);
            }
          }
          this.baselineLoaded = true;
          return;
        }

        for (const o of ordenes) {
          const prevEstado = this.lastKnownStates.get(o.id);
          this.lastKnownStates.set(o.id, o.estado);

          if (o.estado === 'listo' && prevEstado !== 'listo' && !this.notifiedReadyOrders.has(o.id)) {
            this.notifiedReadyOrders.add(o.id);
            this.notifyOrderReady(o);
          } else if (o.estado === 'entregado' || o.estado === 'cancelada') {
            this.notifiedReadyOrders.delete(o.id);
          }
        }
      },
      error: () => {},
    });
  }

  private async notifyOrderReady(orden: Orden): Promise<void> {
    const mesaLabel = orden.mesa?.numero ? `Mesa #${orden.mesa.numero}` : 'Mesa asignada';
    const titulo = 'Pedido listo en Cocina';
    const mensaje = `${mesaLabel} · Orden #${orden.id} lista para servir`;

    if (this.isLocalAvailable()) {
      try {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display === 'granted') {
          await LocalNotifications.schedule({
            notifications: [
              {
                id: Number(orden.id) % 2147483647,
                title: titulo,
                body: mensaje,
                channelId: this.CHANNEL_ID,
                extra: {
                  ordenId: orden.id,
                  mesaId: orden.mesa_id,
                  route: '/tabs/tab3',
                },
              },
            ],
          });
          return;
        }
      } catch {
        // Fallback a toast
      }
    }

    await this.showInAppToast(titulo, mensaje, orden.id);
  }

  private async showInAppToast(header: string, message: string, ordenId?: number): Promise<void> {
    const toast = await this.toastCtrl.create({
      header,
      message,
      duration: 4500,
      position: 'top',
      color: 'success',
      buttons: [
        {
          text: 'Ver',
          handler: () => {
            this.navigateToOrder(ordenId, '/tabs/tab3');
          },
        },
      ],
    });
    await toast.present();
  }

  ngOnDestroy(): void {
    this.stopMonitoring();
    this.authSub?.unsubscribe();
  }
}
