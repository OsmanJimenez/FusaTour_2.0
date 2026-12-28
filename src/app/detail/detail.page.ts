import { CommonModule, DatePipe, DecimalPipe, isPlatformBrowser } from '@angular/common';
import { Component, OnDestroy, PLATFORM_ID, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, combineLatest, map } from 'rxjs';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { AtralumeImageGallery } from '@osmanjimenez/atralume/image-gallery';
import { AtralumeIcon } from '@osmanjimenez/atralume/icon';
import { AtralumeIconButton } from '@osmanjimenez/atralume/icon-button';
import { AtralumeSnackbar } from '@osmanjimenez/atralume/snackbar';
import { Catalogue, Category, Destination, Tag } from '../core/models/catalogue';
import { PreferencesService } from '../core/services/preferences.service';
import { TourDataService } from '../core/services/tour-data.service';
import { categoryFor, categoryName, destinationImages, destinationTags } from '../core/utils/destinations';
import { imageUrl } from '../core/utils/image-url';
import { categoryLink, tagLink } from '../core/utils/links';
import { destinationMapUrl, destinationPublicUrl, trustedMapEmbed } from '../core/native/tour-links';
import { detailCopies } from './detail.copies';
import { FusaNativeSession } from '../core/native/fusa-ota-session';

@Component({
  selector: 'app-detail-page',
  imports: [
    CommonModule,
    AtralumeButton,
    DatePipe,
    DecimalPipe,
    RouterLink,
    AtralumeImageGallery,
    AtralumeIcon,
    AtralumeIconButton,
  ],
  templateUrl: './detail.page.html',
  styleUrl: './detail.page.scss',
})
export class DetailPage implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly data = inject(TourDataService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly preferences = inject(PreferencesService);
  private readonly snackbar = inject(AtralumeSnackbar);
  private readonly nativeSession=inject(FusaNativeSession);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly browser = isPlatformBrowser(this.platformId);

  readonly copies = detailCopies;
  readonly catalogue = signal<Catalogue | null>(null);
  readonly destination = signal<Destination | null>(null);
  readonly fontScale = this.preferences.fontScale;
  readonly nativeAndroid = this.browser && document.documentElement.classList.contains('native-android');
  readonly embeddedMapVisible = signal(false);

  private readonly sub: Subscription;

  constructor() {
    this.sub = combineLatest([
      this.data.catalogue,
      this.route.paramMap.pipe(map((params) => params.get('slug'))),
    ]).subscribe(([catalogue, slug]) => {
      this.catalogue.set(catalogue);
      this.embeddedMapVisible.set(false);
      this.destination.set(catalogue.destinations.find((item) => item.slug === slug) ?? null);
    });
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  imageUrl = imageUrl;
  categoryLink = categoryLink;
  tagLink = tagLink;
  destinationImages = destinationImages;

  categoryFor(categoryId: number): Category | undefined {
    return categoryFor(this.catalogue()?.categories ?? [], categoryId);
  }

  categoryName(categoryId: number): string {
    return categoryName(this.catalogue()?.categories ?? [], categoryId);
  }

  destinationTags(destination: Destination): Tag[] {
    return destinationTags(this.catalogue()?.tags ?? [], destination);
  }

  galleryImages(destination: Destination) {
    return destinationImages(destination).map((fileName, index) => ({
      id: `${destination.id}-${index}`,
      src: imageUrl(fileName),
      alt: `${destination.title}, imagen ${index + 1}`,
      title: destination.title,
    }));
  }

  safeMap(url: string | null): SafeResourceUrl | null {
    const trusted = trustedMapEmbed(url);
    return trusted ? this.sanitizer.bypassSecurityTrustResourceUrl(trusted) : null;
  }

  fontScaleLabel(): string {
    return `${Math.round(this.fontScale() * 100)}%`;
  }

  adjustFont(step: number): void {
    this.preferences.adjustFont(step);
  }

  resetFont(): void {
    this.preferences.resetFont();
  }

  async share(destination: Destination): Promise<void> {
    if (!this.browser) return;
    const url = this.nativeAndroid ? destinationPublicUrl(destination.slug) : `${location.origin}/blog/${destination.slug}`;
    if (this.nativeAndroid) {
      try {
        const { Share } = await import('@capacitor/share');
        await this.nativeSession.run(()=>Share.share({ title: destination.title, text: destination.summary ?? destination.title, url }));
      } catch {
        // User dismissal is benign; offer the public address if the plugin is unavailable.
        this.showToast(this.copies.shareNativeFallback);
      }
      return;
    }
    if (navigator.share) {
      navigator.share({ title: destination.title, text: destination.summary ?? destination.title, url }).catch(() => undefined);
      return;
    }
    navigator.clipboard?.writeText(url)
      .then(() => this.showToast(this.copies.shareCopied))
      .catch(() => this.showToast(this.copies.shareFallback));
  }

  async openMap(destination: Destination): Promise<void> {
    const done=this.nativeAndroid?this.nativeSession.begin():()=>{};
    let listener:{remove():Promise<void>}|undefined;
    try {
      const { Browser } = await import('@capacitor/browser');
      if(!this.nativeAndroid){await Browser.open({url:destinationMapUrl(destination.title)});return;}
      listener=await Browser.addListener('browserFinished',()=>{
        done();void listener?.remove();
      });
      await Browser.open({ url: destinationMapUrl(destination.title) });
    } catch {
      done();void listener?.remove();
      this.showToast(this.copies.mapOpenError);
    }
  }

  private showToast(message: string): void {
    if (!this.browser) return;
    this.snackbar.open({ message, tone: 'info', duration: 2600, position: 'bottom', policy: 'replace' });
  }
}
