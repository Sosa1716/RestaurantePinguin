import { ChangeDetectorRef, Component, NgZone, OnInit } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { Platform } from '@ionic/angular';
import { filter, firstValueFrom, race, timer } from 'rxjs';
import { addIcons } from 'ionicons';
import {
  addOutline,
  alertCircleOutline,
  arrowForwardOutline,
  businessOutline,
  cafeOutline,
  card,
  cardOutline,
  cash,
  cashOutline,
  checkmarkCircle,
  checkmarkCircleOutline,
  checkmarkDoneOutline,
  chevronForward,
  chevronForwardOutline,
  chevronUpOutline,
  closeCircleOutline,
  closeOutline,
  cloudOfflineOutline,
  createOutline,
  documentTextOutline,
  downloadOutline,
  fastFoodOutline,
  flameOutline,
  gridOutline,
  informationCircleOutline,
  lockClosedOutline,
  logInOutline,
  logOutOutline,
  mailOutline,
  notificationsOutline,
  people,
  peopleOutline,
  personOutline,
  receiptOutline,
  refreshOutline,
  restaurant,
  restaurantOutline,
  searchOutline,
  sendOutline,
  settingsOutline,
  shieldCheckmark,
  shieldCheckmarkOutline,
  statsChartOutline,
  swapHorizontalOutline,
  timeOutline,
  trashOutline,
  trendingUpOutline,
  warningOutline,
} from 'ionicons/icons';
import { NotificationService } from './services/notification.service';
import { PwaService } from './services/pwa.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent implements OnInit {
  public splashVisible = true;
  public splashHiding = false;
  private splashDismissed = false;

  constructor(
    public pwaService: PwaService,
    private notificationService: NotificationService,
    private platform: Platform,
    private router: Router,
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef
  ) {
    addIcons({
      'add-outline': addOutline,
      'alert-circle-outline': alertCircleOutline,
      'arrow-forward-outline': arrowForwardOutline,
      'business-outline': businessOutline,
      'cafe-outline': cafeOutline,
      card,
      'card-outline': cardOutline,
      cash,
      'cash-outline': cashOutline,
      'checkmark-circle': checkmarkCircle,
      'checkmark-circle-outline': checkmarkCircleOutline,
      'checkmark-done-outline': checkmarkDoneOutline,
      'chevron-forward': chevronForward,
      'chevron-forward-outline': chevronForwardOutline,
      'chevron-up-outline': chevronUpOutline,
      'close-circle-outline': closeCircleOutline,
      'close-outline': closeOutline,
      'cloud-offline-outline': cloudOfflineOutline,
      'create-outline': createOutline,
      'document-text-outline': documentTextOutline,
      'download-outline': downloadOutline,
      'fast-food-outline': fastFoodOutline,
      'flame-outline': flameOutline,
      'grid-outline': gridOutline,
      'information-circle-outline': informationCircleOutline,
      'lock-closed-outline': lockClosedOutline,
      'log-in-outline': logInOutline,
      'log-out-outline': logOutOutline,
      'mail-outline': mailOutline,
      'notifications-outline': notificationsOutline,
      people,
      'people-outline': peopleOutline,
      'person-outline': personOutline,
      'receipt-outline': receiptOutline,
      'refresh-outline': refreshOutline,
      restaurant,
      'restaurant-outline': restaurantOutline,
      'search-outline': searchOutline,
      'send-outline': sendOutline,
      'settings-outline': settingsOutline,
      'shield-checkmark': shieldCheckmark,
      'shield-checkmark-outline': shieldCheckmarkOutline,
      'stats-chart-outline': statsChartOutline,
      'swap-horizontal-outline': swapHorizontalOutline,
      'time-outline': timeOutline,
      'trash-outline': trashOutline,
      'trending-up-outline': trendingUpOutline,
      'warning-outline': warningOutline,
    });
  }

  ngOnInit() {
    this.initializeApp();
  }

  private async initializeApp(): Promise<void> {
    // Failsafe absoluto para que el splash nunca quede trabado aunque falle la plataforma
    const hardFailsafe = setTimeout(() => {
      this.hideSplashSafely();
    }, 1200);

    try {
      this.notificationService.init();

      const firstNav$ = this.router.events.pipe(
        filter(
          (e) =>
            e instanceof NavigationEnd ||
            e instanceof NavigationCancel ||
            e instanceof NavigationError
        )
      );

      await Promise.all([
        this.platform.ready().catch(() => {}),
        firstValueFrom(race(firstNav$, timer(450))).catch(() => {}),
      ]);
    } catch {
      // Continuar al cierre de splash aunque falle la inicialización
    } finally {
      clearTimeout(hardFailsafe);
      await this.hideSplashSafely();
    }
  }

  private async hideSplashSafely(): Promise<void> {
    if (this.splashDismissed) return;
    this.splashDismissed = true;

    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SplashScreen')) {
      try {
        await SplashScreen.hide({ fadeOutDuration: 220 });
      } catch {
        // Ignorar si ya estaba oculto
      }
    }

    this.ngZone.run(() => {
      this.splashHiding = true;
      this.cdr.detectChanges();
      setTimeout(() => {
        this.splashVisible = false;
        this.cdr.detectChanges();
      }, 220);
    });
  }
}
