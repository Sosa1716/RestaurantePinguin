export interface User {
  id: number;
  nombre: string;
  email: string;
  rol: string;
}

export interface AuthResponse {
  mensaje: string;
  token: string;
  usuario: User;
}

export interface Categoria {
  id: number;
  nombre: string;
  descripcion?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Platillo {
  id: number;
  categoria_id: number;
  nombre: string;
  descripcion: string;
  precio: number | string;
  categoria?: Categoria;
}

export interface Mesa {
  id: number;
  numero: number;
  capacidad: number;
  estado: 'disponible' | 'ocupada';
}

export interface OrdenItemRequest {
  platillo_id: number;
  cantidad: number;
  notas?: string;
}

export interface NuevaOrdenRequest {
  mesa_id: number;
  items: OrdenItemRequest[];
}

export interface OrdenDetalle {
  id?: number;
  orden_id?: number;
  platillo_id: number;
  cantidad: number;
  precio: number | string;
  notas?: string | null;
  platillo?: Platillo;
}

export interface Orden {
  id: number;
  mesa_id: number;
  user_id: number;
  estado: 'pendiente' | 'preparando' | 'listo' | 'entregado' | 'cancelada';
  total: number | string;
  mesa?: Mesa;
  user?: User;
  detalles?: OrdenDetalle[];
  created_at: string;
  updated_at?: string;
}

export interface CartItem {
  platillo: Platillo;
  cantidad: number;
  notas: string;
  comensal: number;
}

export interface PagoRequest {
  orden_id: number;
  metodo: 'efectivo' | 'tarjeta';
}
