import { Component } from '@angular/core';
import { QRScannerComponent } from './components/qr-scanner/qr-scanner.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [QRScannerComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
}