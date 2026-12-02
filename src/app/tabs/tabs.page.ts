import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CartService } from '../services/cart.service';
import { ApiService } from '../services/api.service';

@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  standalone: false,
})
export class TabsPage implements OnInit {
  public cartCount = 0;
  public isAdmin = false;

  constructor(
    public cartService: CartService,
    public apiService: ApiService,
    private router: Router
  ) {}

  ngOnInit() {
    this.cartService.items$.subscribe((items) => {
      this.cartCount = items.reduce((sum, i) => sum + i.cantidad, 0);
    });

    this.apiService.currentUser$.subscribe((u) => {
      const rol = u?.rol?.toLowerCase();
      this.isAdmin = rol === 'admin' || rol === 'administrador';
    });
  }
}
