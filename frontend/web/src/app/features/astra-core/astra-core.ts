import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
} from '@angular/core';
import * as THREE from 'three';

@Component({
  selector: 'app-astra-core',
  standalone: true,
  templateUrl: './astra-core.html',
  styleUrl: './astra-core.css',
})
export class AstraCoreComponent implements AfterViewInit, OnDestroy {
  @ViewChild('astraCanvas', { static: true })
  canvasRef!: ElementRef<HTMLCanvasElement>;

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;

  private core!: THREE.Mesh;
  private rings: THREE.Mesh[] = [];

  private animationFrameId = 0;

  ngAfterViewInit(): void {
    this.initializeScene();
    this.createCore();
    this.createRings();
    this.animate();
  }

  private initializeScene(): void {
    const canvas = this.canvasRef.nativeElement;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      45,
      canvas.clientWidth / canvas.clientHeight,
      0.1,
      100
    );

    this.camera.position.z = 5;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });

    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, 2)
    );

    this.renderer.setSize(
      canvas.clientWidth,
      canvas.clientHeight,
      false
    );
  }

  private createCore(): void {
    const geometry = new THREE.IcosahedronGeometry(1, 4);

    const material = new THREE.MeshBasicMaterial({
      wireframe: true,
      color: 0xff9d00,
      transparent: true,
      opacity: 0.9,
    });

    this.core = new THREE.Mesh(geometry, material);

    this.scene.add(this.core);
  }

  private createRings(): void {
    const ringGeometry = new THREE.TorusGeometry(
      1.35,
      0.012,
      16,
      160
    );

    const rotations = [
      [0.2, 0, 0],
      [1.2, 0.5, 0],
      [0.5, 1.2, 0.8],
    ];

    rotations.forEach(([x, y, z]) => {
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: 0xff9d00,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });

      const ring = new THREE.Mesh(
        ringGeometry,
        ringMaterial
      );

      ring.rotation.set(x, y, z);

      this.rings.push(ring);
      this.scene.add(ring);
    });
  }

  private animate = (): void => {
    this.animationFrameId = requestAnimationFrame(
      this.animate
    );

    if (this.core) {
      this.core.rotation.x += 0.002;
      this.core.rotation.y += 0.004;
    }

    this.rings.forEach((ring, index) => {
      ring.rotation.x += 0.001 + index * 0.0005;
      ring.rotation.y += 0.002 + index * 0.0007;
    });

    this.renderer.render(
      this.scene,
      this.camera
    );
  };

  ngOnDestroy(): void {
    cancelAnimationFrame(this.animationFrameId);

    this.renderer.dispose();
  }
}