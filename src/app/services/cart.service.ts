import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { CartItem, Mesa, NuevaOrdenRequest, Platillo } from '../models/restaurant.models';

@Injectable({
  providedIn: 'root',
})
export class CartService {
  private mesaSubject = new BehaviorSubject<Mesa | null>(null);
  public mesa$ = this.mesaSubject.asObservable();

  private comensalesSubject = new BehaviorSubject<number>(1);
  public comensales$ = this.comensalesSubject.asObservable();

  private comensalActivoSubject = new BehaviorSubject<number>(1);
  public comensalActivo$ = this.comensalActivoSubject.asObservable();

  private itemsSubject = new BehaviorSubject<CartItem[]>([]);
  public items$ = this.itemsSubject.asObservable();

  constructor() {}

  public setMesa(mesa: Mesa | null): void {
    const prevMesa = this.mesaSubject.value;
    this.mesaSubject.next(mesa);
    if (!mesa || (prevMesa && prevMesa.id !== mesa.id)) {
      this.comensalesSubject.next(1);
      this.comensalActivoSubject.next(1);
    }
  }

  public getMesa(): Mesa | null {
    return this.mesaSubject.value;
  }

  public setComensales(cantidad: number): void {
    const safeCount = Math.max(1, Math.min(20, Math.floor(cantidad) || 1));
    this.comensalesSubject.next(safeCount);
    if (this.comensalActivoSubject.value > safeCount) {
      this.comensalActivoSubject.next(safeCount);
    }
    // Filtrar ítems que excedan el nuevo número de comensales
    const filtered = this.itemsSubject.value.filter((item) => item.comensal <= safeCount);
    if (filtered.length !== this.itemsSubject.value.length) {
      this.itemsSubject.next(filtered);
    }
  }

  public getComensales(): number {
    return this.comensalesSubject.value;
  }

  public setComensalActivo(comensal: number): void {
    const max = this.comensalesSubject.value;
    const safe = Math.max(1, Math.min(max, comensal));
    this.comensalActivoSubject.next(safe);
  }

  public getComensalActivo(): number {
    return this.comensalActivoSubject.value;
  }

  public getItems(): CartItem[] {
    return this.itemsSubject.value;
  }

  public getItemsPorComensal(comensal: number): CartItem[] {
    return this.itemsSubject.value.filter((item) => item.comensal === comensal);
  }

  public addItem(platillo: Platillo, cantidad = 1, notas = '', comensal?: number): void {
    const targetComensal = comensal ?? this.comensalActivoSubject.value;
    const currentItems = [...this.itemsSubject.value];
    const index = currentItems.findIndex(
      (item) => item.platillo.id === platillo.id && item.comensal === targetComensal
    );

    if (index >= 0) {
      currentItems[index] = {
        ...currentItems[index],
        cantidad: currentItems[index].cantidad + cantidad,
        notas: notas ? notas : currentItems[index].notas,
      };
    } else {
      currentItems.push({
        platillo,
        cantidad,
        notas,
        comensal: targetComensal,
      });
    }

    this.itemsSubject.next(currentItems);
  }

  public removeItem(platilloId: number, comensal?: number): void {
    const targetComensal = comensal ?? this.comensalActivoSubject.value;
    const currentItems = this.itemsSubject.value.filter(
      (item) => !(item.platillo.id === platilloId && item.comensal === targetComensal)
    );
    this.itemsSubject.next(currentItems);
  }

  public incrementCantidad(platilloId: number, comensal?: number): void {
    const targetComensal = comensal ?? this.comensalActivoSubject.value;
    const currentItems = [...this.itemsSubject.value];
    const index = currentItems.findIndex(
      (item) => item.platillo.id === platilloId && item.comensal === targetComensal
    );
    if (index >= 0) {
      currentItems[index] = {
        ...currentItems[index],
        cantidad: currentItems[index].cantidad + 1,
      };
      this.itemsSubject.next(currentItems);
    }
  }

  public decrementCantidad(platilloId: number, comensal?: number): void {
    const targetComensal = comensal ?? this.comensalActivoSubject.value;
    const currentItems = [...this.itemsSubject.value];
    const index = currentItems.findIndex(
      (item) => item.platillo.id === platilloId && item.comensal === targetComensal
    );
    if (index >= 0) {
      if (currentItems[index].cantidad > 1) {
        currentItems[index] = {
          ...currentItems[index],
          cantidad: currentItems[index].cantidad - 1,
        };
        this.itemsSubject.next(currentItems);
      } else {
        this.removeItem(platilloId, targetComensal);
      }
    }
  }

  public setNotas(platilloId: number, notas: string, comensal?: number): void {
    const targetComensal = comensal ?? this.comensalActivoSubject.value;
    const currentItems = [...this.itemsSubject.value];
    const index = currentItems.findIndex(
      (item) => item.platillo.id === platilloId && item.comensal === targetComensal
    );
    if (index >= 0) {
      currentItems[index] = {
        ...currentItems[index],
        notas,
      };
      this.itemsSubject.next(currentItems);
    }
  }

  public getItem(platilloId: number, comensal?: number): CartItem | undefined {
    const targetComensal = comensal ?? this.comensalActivoSubject.value;
    return this.itemsSubject.value.find(
      (item) => item.platillo.id === platilloId && item.comensal === targetComensal
    );
  }

  public getTotal(): number {
    return this.itemsSubject.value.reduce((total, item) => {
      const price =
        typeof item.platillo.precio === 'string'
          ? parseFloat(item.platillo.precio)
          : item.platillo.precio;
      return total + (isNaN(price) ? 0 : price * item.cantidad);
    }, 0);
  }

  public getTotalPorComensal(comensal: number): number {
    return this.getItemsPorComensal(comensal).reduce((total, item) => {
      const price =
        typeof item.platillo.precio === 'string'
          ? parseFloat(item.platillo.precio)
          : item.platillo.precio;
      return total + (isNaN(price) ? 0 : price * item.cantidad);
    }, 0);
  }

  public getItemCount(): number {
    return this.itemsSubject.value.reduce((count, item) => count + item.cantidad, 0);
  }

  public getItemCountPorComensal(comensal: number): number {
    return this.getItemsPorComensal(comensal).reduce((count, item) => count + item.cantidad, 0);
  }

  public clear(): void {
    this.itemsSubject.next([]);
  }

  public resetAll(): void {
    this.mesaSubject.next(null);
    this.comensalesSubject.next(1);
    this.comensalActivoSubject.next(1);
    this.itemsSubject.next([]);
  }

  public prepareOrderPayload(): NuevaOrdenRequest | null {
    const mesa = this.getMesa();
    const items = this.getItems();
    const totalComensales = this.getComensales();

    if (!mesa || items.length === 0) {
      return null;
    }

    return {
      mesa_id: Number(mesa.id),
      items: items.map((i) => {
        const cleanNota = i.notas ? i.notas.trim() : '';
        let finalNota: string | undefined;

        if (totalComensales > 1) {
          finalNota = cleanNota
            ? `[Persona ${i.comensal}] ${cleanNota}`
            : `[Persona ${i.comensal}]`;
        } else if (cleanNota) {
          finalNota = cleanNota;
        }

        if (finalNota && finalNota.length > 250) {
          finalNota = finalNota.slice(0, 250);
        }

        return {
          platillo_id: Number(i.platillo.id),
          cantidad: Number(i.cantidad),
          ...(finalNota ? { notas: finalNota } : {}),
        };
      }),
    };
  }
}
