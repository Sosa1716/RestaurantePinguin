import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import {
  BehaviorSubject, Observable, Subject,
  catchError, map, of, shareReplay,
  tap, throwError, timeout
} from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AuthResponse,
  Categoria,
  Mesa,
  NuevaOrdenRequest,
  Orden,
  PagoRequest,
  Platillo,
  User,
} from '../models/restaurant.models';

@Injectable({
  providedIn: 'root',
})
export class ApiService {
  private readonly STORAGE_KEY_TOKEN = 'restaurant_auth_token';
  private readonly STORAGE_KEY_USER = 'restaurant_auth_user';
  private readonly STORAGE_KEY_API_URL = 'restaurant_api_url';
  private readonly STORAGE_KEY_CACHE_CATS = 'restaurant_cache_categorias';
  private readonly STORAGE_KEY_CACHE_PLATILLOS = 'restaurant_cache_platillos';
  private readonly REQUEST_TIMEOUT = 45000; // 45s para cold-start en login/conexión
  private readonly OPERATIONAL_TIMEOUT = 20000; // 20s para consultas operativas rápidas

  private currentUserSubject = new BehaviorSubject<User | null>(null);
  public currentUser$ = this.currentUserSubject.asObservable();

  private isAuthenticatedSubject = new BehaviorSubject<boolean>(false);
  public isAuthenticated$ = this.isAuthenticatedSubject.asObservable();

  private serverConnectedSubject = new BehaviorSubject<boolean>(true);
  public serverConnected$ = this.serverConnectedSubject.asObservable();

  private dataChangedSubject = new Subject<'mesas' | 'ordenes' | 'all'>();
  public dataChanged$ = this.dataChangedSubject.asObservable();

  // --- CACHÉ EN MEMORIA (solo para catálogo de menú) ---
  private platillosCache$: Observable<Platillo[]> | null = null;
  private categoriasCache$: Observable<Categoria[]> | null = null;

  // Headers pre-construidos (se reconstruyen solo al cambiar el token)
  private _cachedToken: string | null = null;
  private _cachedHeaders: HttpHeaders | null = null;

  constructor(private http: HttpClient, private router: Router) {
    this.initAuthFromStorage();
  }

  // --- CONFIGURACIÓN DE URL DEL SERVIDOR ---
  public getApiUrl(): string {
    const saved = localStorage.getItem(this.STORAGE_KEY_API_URL);
    if (saved && saved.trim() !== '') {
      const clean = saved.trim().replace(/\/+$/, '');
      // Si el navegador guardó 127.0.0.1 o localhost de sesiones previas, migrar automáticamente al nuevo endpoint
      if (clean.includes('127.0.0.1') || clean.includes('localhost')) {
        localStorage.removeItem(this.STORAGE_KEY_API_URL);
        return environment.apiUrl.replace(/\/+$/, '');
      }
      return clean;
    }
    return environment.apiUrl.replace(/\/+$/, '');
  }

  public setApiUrl(url: string): void {
    if (url && url.trim() !== '') {
      let cleanUrl = url.trim().replace(/\/+$/, '');
      if (!cleanUrl.endsWith('/api')) {
        cleanUrl = `${cleanUrl}/api`;
      }
      localStorage.setItem(this.STORAGE_KEY_API_URL, cleanUrl);
    } else {
      localStorage.removeItem(this.STORAGE_KEY_API_URL);
    }
  }

  public resetApiUrl(): void {
    localStorage.removeItem(this.STORAGE_KEY_API_URL);
  }

  // --- TOKEN Y AUTENTICACIÓN ---
  public getToken(): string | null {
    return localStorage.getItem(this.STORAGE_KEY_TOKEN);
  }

  public getCurrentUser(): User | null {
    return this.currentUserSubject.value;
  }

  public isAuth(): boolean {
    return !!this.getToken();
  }

  private initAuthFromStorage(): void {
    const token = this.getToken();
    const userStr = localStorage.getItem(this.STORAGE_KEY_USER);

    if (token && userStr) {
      try {
        const user: User = JSON.parse(userStr);
        this.currentUserSubject.next(user);
        this.isAuthenticatedSubject.next(true);
      } catch {
        this.clearSession();
      }
    } else {
      this.clearSession();
    }
  }

  public saveSession(token: string, user: User): void {
    localStorage.setItem(this.STORAGE_KEY_TOKEN, token);
    localStorage.setItem(this.STORAGE_KEY_USER, JSON.stringify(user));
    this.invalidateCache('all');
    this.currentUserSubject.next(user);
    this.isAuthenticatedSubject.next(true);
  }

  public clearSession(): void {
    localStorage.removeItem(this.STORAGE_KEY_TOKEN);
    localStorage.removeItem(this.STORAGE_KEY_USER);
    localStorage.removeItem(this.STORAGE_KEY_CACHE_CATS);
    localStorage.removeItem(this.STORAGE_KEY_CACHE_PLATILLOS);
    this.currentUserSubject.next(null);
    this.isAuthenticatedSubject.next(false);
    this.invalidateCache('all');
    this._cachedToken = null;
    this._cachedHeaders = null;
  }

  public getCachedCategorias(): Categoria[] {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY_CACHE_CATS);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  public getCachedPlatillos(): Platillo[] {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY_CACHE_PLATILLOS);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  private getHeaders(): HttpHeaders {
    const token = this.getToken();
    // Reutilizar headers cacheados si el token no cambió
    if (token === this._cachedToken && this._cachedHeaders) {
      return this._cachedHeaders;
    }
    this._cachedToken = token;
    this._cachedHeaders = new HttpHeaders({
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    });
    return this._cachedHeaders;
  }

  /** Invalida cachés de menú */
  public invalidateCache(target: 'mesas' | 'ordenes' | 'menu' | 'all' = 'all'): void {
    if (target === 'all' || target === 'menu') {
      this.platillosCache$ = null;
      this.categoriasCache$ = null;
    }
  }

  private handleError(err: any): Observable<never> {
    if (err.status === 0) {
      this.serverConnectedSubject.next(false);
    } else if (err.status === 401) {
      // Token expirado o inválido: limpiar sesión y redirigir al login
      this.clearSession();
      this.router.navigate(['/login']);
    }
    return throwError(() => err);
  }

  // --- ENDPOINTS AUTENTICACIÓN ---
  public login(email: string, password: string): Observable<AuthResponse> {
    const url = `${this.getApiUrl()}/login`;
    return this.http
      .post<AuthResponse>(url, { email, password }, { headers: this.getHeaders() })
      .pipe(
        timeout(this.REQUEST_TIMEOUT),
        tap((res) => {
          if (res && res.token && res.usuario) {
            this.saveSession(res.token, res.usuario);
            this.serverConnectedSubject.next(true);
          }
        }),
        catchError((err) => {
          if (err.status === 0) {
            this.serverConnectedSubject.next(false);
          }
          return throwError(() => err);
        })
      );
  }

  public logout(): Observable<any> {
    const url = `${this.getApiUrl()}/logout`;
    return this.http
      .post(url, {}, { headers: this.getHeaders() })
      .pipe(
        timeout(this.REQUEST_TIMEOUT),
        tap(() => {
          this.clearSession();
          this.router.navigate(['/login']);
        }),
        catchError(() => {
          this.clearSession();
          this.router.navigate(['/login']);
          return of(null);
        })
      );
  }

  public me(): Observable<any> {
    const url = `${this.getApiUrl()}/me`;
    return this.http.get(url, { headers: this.getHeaders() }).pipe(
      timeout(this.REQUEST_TIMEOUT),
      catchError((err) => this.handleError(err))
    );
  }

  // --- ENDPOINTS RESTAURANTE (MÓVIL / MESERO) ---

  /** Normaliza respuestas de Laravel (array directo o envuelto en { data: [...] }) */
  private extractArray<T>(res: any, key?: string): T[] {
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.data)) return res.data;
    if (key && res && Array.isArray(res[key])) return res[key];
    return [];
  }

  // Obtener catálogo de mesas (siempre directo al servidor para estado en vivo)
  public getMesas(_forceRefresh = false): Observable<Mesa[]> {
    const url = `${this.getApiUrl()}/mesas`;
    return this.http.get<any>(url, { headers: this.getHeaders() }).pipe(
      timeout(this.OPERATIONAL_TIMEOUT),
      map((res) => this.extractArray<Mesa>(res, 'mesas')),
      tap(() => this.serverConnectedSubject.next(true)),
      catchError((err) => this.handleError(err))
    );
  }

  // Obtener categorías del menú
  public getCategorias(forceRefresh = false): Observable<Categoria[]> {
    if (forceRefresh) this.categoriasCache$ = null;
    if (!this.categoriasCache$) {
      const url = `${this.getApiUrl()}/categorias`;
      this.categoriasCache$ = this.http.get<any>(url, { headers: this.getHeaders() }).pipe(
        timeout(this.OPERATIONAL_TIMEOUT),
        map((res) => this.extractArray<Categoria>(res, 'categorias')),
        tap((cats) => {
          try {
            localStorage.setItem(this.STORAGE_KEY_CACHE_CATS, JSON.stringify(cats));
          } catch {}
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
        catchError((err) => {
          this.categoriasCache$ = null;
          return this.handleError(err);
        })
      );
    }
    return this.categoriasCache$;
  }

  // Obtener platillos del menú
  public getPlatillos(forceRefresh = false): Observable<Platillo[]> {
    if (forceRefresh) this.platillosCache$ = null;
    if (!this.platillosCache$) {
      const url = `${this.getApiUrl()}/platillos`;
      this.platillosCache$ = this.http.get<any>(url, { headers: this.getHeaders() }).pipe(
        timeout(this.OPERATIONAL_TIMEOUT),
        map((res) => this.extractArray<Platillo>(res, 'platillos')),
        tap((dishes) => {
          try {
            localStorage.setItem(this.STORAGE_KEY_CACHE_PLATILLOS, JSON.stringify(dishes));
          } catch {}
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
        catchError((err) => {
          this.platillosCache$ = null;
          return this.handleError(err);
        })
      );
    }
    return this.platillosCache$;
  }

  // Obtener todas las órdenes (siempre directo al servidor)
  public getOrdenes(_forceRefresh = false): Observable<Orden[]> {
    const url = `${this.getApiUrl()}/ordenes`;
    return this.http.get<any>(url, { headers: this.getHeaders() }).pipe(
      timeout(this.OPERATIONAL_TIMEOUT),
      map((res) => this.extractArray<Orden>(res, 'ordenes')),
      tap(() => this.serverConnectedSubject.next(true)),
      catchError((err) => this.handleError(err))
    );
  }

  // Obtener una orden específica
  public getOrden(id: number): Observable<Orden> {
    const url = `${this.getApiUrl()}/ordenes/${id}`;
    return this.http.get<Orden>(url, { headers: this.getHeaders() }).pipe(
      timeout(this.REQUEST_TIMEOUT),
      catchError((err) => this.handleError(err))
    );
  }

  // CREAR COMANDA DESDE EL CELULAR (POST /api/ordenes)
  // El frontend envía mesa_id y platillo_id con cantidades y notas.
  // El backend calcula precios reales y total en base de datos.
  public crearOrden(comanda: NuevaOrdenRequest): Observable<{ mensaje: string; orden: Orden }> {
    const url = `${this.getApiUrl()}/ordenes`;
    return this.http
      .post<{ mensaje: string; orden: Orden }>(url, comanda, { headers: this.getHeaders() })
      .pipe(
        timeout(this.REQUEST_TIMEOUT),
        tap(() => {
          this.serverConnectedSubject.next(true);
          this.invalidateCache('mesas');
          this.invalidateCache('ordenes');
          this.dataChangedSubject.next('all');
        }),
        catchError((err) => this.handleError(err))
      );
  }

  // Actualizar estado de comanda (ej. Marcar como entregado)
  public actualizarEstadoOrden(ordenId: number, estado: string): Observable<{ mensaje: string; orden: Orden }> {
    const url = `${this.getApiUrl()}/ordenes/${ordenId}/estado`;
    return this.http
      .patch<{ mensaje: string; orden: Orden }>(url, { estado }, { headers: this.getHeaders() })
      .pipe(
        timeout(this.REQUEST_TIMEOUT),
        tap(() => {
          this.invalidateCache('ordenes');
          if (estado === 'entregado' || estado === 'cancelada') {
            this.invalidateCache('mesas');
          }
          this.dataChangedSubject.next('all');
        }),
        catchError((err) => this.handleError(err))
      );
  }

  // Registrar cobro de comanda (POST /api/pagos)
  // El backend determina el monto a partir del total real de la orden y libera la mesa.
  public registrarPago(pago: PagoRequest): Observable<any> {
    const url = `${this.getApiUrl()}/pagos`;
    const payload = {
      orden_id: pago.orden_id,
      metodo: pago.metodo,
    };
    return this.http
      .post(url, payload, { headers: this.getHeaders() })
      .pipe(
        timeout(this.REQUEST_TIMEOUT),
        tap(() => {
          this.invalidateCache('mesas');
          this.invalidateCache('ordenes');
          this.dataChangedSubject.next('all');
        }),
        catchError((err) => this.handleError(err))
      );
  }

  // Registrar token FCM del dispositivo para notificaciones de cocina (POST /api/dispositivos/token)
  public registrarFcmToken(token: string, plataforma = 'android'): Observable<any> {
    const url = `${this.getApiUrl()}/dispositivos/token`;
    return this.http
      .post(url, { token, plataforma }, { headers: this.getHeaders() })
      .pipe(
        timeout(15000),
        catchError(() => of(null)) // No bloquear la app si el endpoint aún no está desplegado
      );
  }

  // Desregistrar token FCM al cerrar sesión (DELETE /api/dispositivos/token)
  public eliminarFcmToken(token: string): Observable<any> {
    const url = `${this.getApiUrl()}/dispositivos/token`;
    return this.http
      .delete(url, { headers: this.getHeaders(), body: { token } })
      .pipe(
        timeout(10000),
        catchError(() => of(null))
      );
  }

  // Probar conectividad con el servidor Laravel (soporta cold start de Render)
  public probarConexion(): Observable<boolean> {
    const url = `${this.getApiUrl()}/mesas`;
    return this.http.get(url, { headers: this.getHeaders() }).pipe(
      timeout(30000),
      map(() => {
        this.serverConnectedSubject.next(true);
        return true;
      }),
      catchError(() => {
        this.serverConnectedSubject.next(false);
        return of(false);
      })
    );
  }
}
