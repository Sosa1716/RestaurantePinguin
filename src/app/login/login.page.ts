import { Component, NgZone, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { LoadingController, ToastController } from '@ionic/angular';
import { ApiService } from '../services/api.service';
import { PwaService } from '../services/pwa.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: false,
})
export class LoginPage implements OnInit {
  public email = '';
  public password = '';
  public apiUrl = '';
  public showServerConfig = false;
  public loadingLogin = false;
  public errorMessage: string | null = null;
  public selectedRole: 'mesero' | 'admin' | null = null;

  constructor(
    public apiService: ApiService,
    public pwaService: PwaService,
    private router: Router,
    private loadingCtrl: LoadingController,
    private toastCtrl: ToastController,
    private ngZone: NgZone
  ) {}

  ngOnInit() {
    this.apiUrl = this.apiService.getApiUrl();
  }

  ionViewWillEnter() {
    this.apiUrl = this.apiService.getApiUrl();
    if (this.apiService.isAuth()) {
      const rol = this.apiService.getCurrentUser()?.rol?.toLowerCase();
      this.router.navigate(rol === 'admin' || rol === 'administrador' ? ['/admin'] : ['/tabs/tab1'], {
        replaceUrl: true,
      });
    }
  }

  seleccionarRol(rol: 'mesero' | 'admin') {
    this.selectedRole = rol;
    this.email = rol === 'admin' ? 'admin@restaurante.com' : 'mesero@restaurante.com';
    this.errorMessage = null;
  }

  async iniciarSesion() {
    if (!this.email || !this.password) {
      this.errorMessage = 'Por favor ingresa correo y contraseña';
      return;
    }

    this.loadingLogin = true;
    this.errorMessage = null;

    const loading = await this.loadingCtrl.create({
      message: 'Conectando con Laravel...',
      spinner: 'bubbles',
    });
    await loading.present();

    this.apiService.login(this.email, this.password).subscribe({
      next: async (res) => {
        this.loadingLogin = false;
        this.mostrarToast(`¡Bienvenido, ${res.usuario.nombre}! (${res.usuario.rol})`, 'success');

        await loading.dismiss();

        // Asegurar navegación dentro de NgZone tras la promesa nativa de Ionic
        this.ngZone.run(() => {
          const rol = res.usuario.rol?.toLowerCase();
          if (rol === 'admin' || rol === 'administrador') {
            this.router.navigate(['/admin'], { replaceUrl: true });
          } else {
            this.router.navigate(['/tabs/tab1'], { replaceUrl: true });
          }
        });
      },
      error: async (err) => {
        await loading.dismiss();
        this.ngZone.run(() => {
          this.loadingLogin = false;
          if (err.name === 'TimeoutError') {
            this.errorMessage = `El servidor tardó en responder (${this.apiService.getApiUrl()}). Si Render estaba suspendido, intenta de nuevo en unos segundos.`;
          } else if (err.status === 0) {
            this.errorMessage = `No se pudo conectar con ${this.apiService.getApiUrl()}. Revisa tu URL de Render en Servidor abajo.`;
          } else if (err.status === 422 || err.status === 401) {
            this.errorMessage = err.error?.message || err.error?.mensaje || 'Credenciales incorrectas';
          } else {
            this.errorMessage = err.error?.message || err.error?.mensaje || 'Error al conectar con el servidor';
          }
        });
      },
    });
  }

  guardarApiUrl() {
    if (!this.apiUrl || this.apiUrl.trim() === '') return;
    this.apiService.setApiUrl(this.apiUrl);
    this.apiUrl = this.apiService.getApiUrl();
    this.mostrarToast(`URL actualizada: ${this.apiUrl}`, 'primary');
  }

  async probarConexion() {
    this.guardarApiUrl();
    const loading = await this.loadingCtrl.create({
      message: 'Probando conexión con el servidor... (esperando respuesta de Render)',
      spinner: 'bubbles',
    });
    await loading.present();

    this.apiService.probarConexion().subscribe({
      next: async (ok) => {
        await loading.dismiss();
        if (ok) {
          this.mostrarToast('✅ Servidor en Render conectado exitosamente', 'success');
        } else {
          this.mostrarToast('❌ El servidor no respondió. Verifica la URL en Render.', 'danger');
        }
      },
      error: async () => {
        await loading.dismiss();
        this.mostrarToast('❌ Error de conexión con Render', 'danger');
      },
    });
  }

  private async mostrarToast(mensaje: string, color: string) {
    const toast = await this.toastCtrl.create({
      message: mensaje,
      duration: 3000,
      position: 'bottom',
      color: color,
    });
    await toast.present();
  }
}
