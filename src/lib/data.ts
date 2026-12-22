import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from './supabase-data';
import { db, handleFirestoreError, OperationType } from './supabase-data';
import {
  ADMIN_EMAIL,
  DEFAULT_MIN_WITHDRAWAL_NGN,
  DEFAULT_PLATFORM_FEE_PCT,
  DEFAULT_WITHDRAWAL_FEE_NGN,
  IS_RECURRING_TYPE,
  type AffiliateLink,
  type AppNotification,
  type BankAccount,
  type Coupon,
  type CourseModule,
  type HelpTicket,
  type Order,
  type PlatformSettings,
  type Product,
  type ProductReview,
  type SalesCampaign,
  type Storefront,
  type SubscriptionRecord,
  type SupportedCurrency,
  type UserProfile,
  type Withdrawal,
  type WithdrawalStatus,
} from './types';

function makeAffiliateCode(name: string, uid: string): string {
  const prefix = name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'KAV';
  const suffix = uid.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || '1001';
  return `${prefix}_${suffix}`;
}

export async function ensureUserProfile(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}): Promise<UserProfile> {
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) return snap.data() as UserProfile;
    const cleanName = (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 100);
    const profile: UserProfile = {
      uid: user.uid,
      email: user.email || '',
      displayName: cleanName,
      photoURL: user.photoURL || '',
      role: 'user',
      affiliateCode: makeAffiliateCode(cleanName, user.uid),
      preferredCurrency: 'NGN',
    };
    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const fresh = await getDoc(ref);
    return (fresh.exists() ? fresh.data() : profile) as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  payload: {
    displayName: string;
    affiliateCode: string;
    preferredCurrency?: SupportedCurrency;
    bankCode?: string;
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
  }
): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    const updates: Record<string, unknown> = {
      displayName: payload.displayName.trim().slice(0, 100),
      affiliateCode: payload.affiliateCode
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_\-]/g, '')
        .slice(0, 40),
      updatedAt: serverTimestamp(),
    };
    if (payload.preferredCurrency) updates.preferredCurrency = payload.preferredCurrency;
    if (payload.bankCode !== undefined) updates.bankCode = payload.bankCode.trim().slice(0, 20);
    if (payload.bankName !== undefined) updates.bankName = payload.bankName.trim().slice(0, 100);
    if (payload.accountNumber !== undefined) updates.accountNumber = payload.accountNumber.trim().slice(0, 20);
    if (payload.accountName !== undefined) updates.accountName = payload.accountName.trim().slice(0, 120);
    await updateDoc(ref, updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function checkIsAdmin(uid: string, email?: string | null): Promise<boolean> {
  if (email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// ---------- Bank Accounts ----------
export async function fetchUserBankAccounts(userId: string): Promise<BankAccount[]> {
  try {
    const q = query(collection(db, 'bankAccounts'), where('userId', '==', userId), limit(20));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BankAccount)
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'bankAccounts');
  }
}

export async function saveBankAccount(
  existingId: string | null,
  data: {
    userId: string;
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
    label?: string;
    isDefault: boolean;
    isVerified: boolean;
  }
): Promise<BankAccount> {
  const id = existingId || `bnk_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const ref = doc(db, 'bankAccounts', id);
  try {
    if (data.isDefault) {
      const existing = await fetchUserBankAccounts(data.userId);
      const batch = writeBatch(db);
      for (const acc of existing) {
        if (acc.id !== id && acc.isDefault) {
          batch.update(doc(db, 'bankAccounts', acc.id), {
            isDefault: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }

    if (!existingId) {
      await setDoc(ref, {
        id,
        userId: data.userId,
        bankCode: data.bankCode.trim().slice(0, 20),
        bankName: data.bankName.trim().slice(0, 100),
        accountNumber: data.accountNumber.trim().slice(0, 20),
        accountName: data.accountName.trim().slice(0, 120),
        label: (data.label || '').trim().slice(0, 60),
        isDefault: data.isDefault,
        isVerified: data.isVerified,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        bankCode: data.bankCode.trim().slice(0, 20),
        bankName: data.bankName.trim().slice(0, 100),
        accountNumber: data.accountNumber.trim().slice(0, 20),
        accountName: data.accountName.trim().slice(0, 120),
        label: (data.label || '').trim().slice(0, 60),
        isDefault: data.isDefault,
        isVerified: data.isVerified,
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(ref);
    return fresh.data() as BankAccount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `bankAccounts/${id}`);
  }
}

export async function removeBankAccount(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'bankAccounts', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `bankAccounts/${id}`);
  }
}

// ---------- Platform Settings ----------
export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'config'));
    if (snap.exists()) return snap.data() as PlatformSettings;
  } catch {
    // use defaults
  }
  return {
    platformFeePct: DEFAULT_PLATFORM_FEE_PCT,
    minWithdrawalNgn: DEFAULT_MIN_WITHDRAWAL_NGN,
    withdrawalFeeNgn: DEFAULT_WITHDRAWAL_FEE_NGN,
    payoutScheduleNote: 'Verified payouts are reviewed and settled within 24 hours on business days.',
    currency: 'NGN',
    allowNewCreators: true,
  };
}

export async function savePlatformSettings(settings: {
  platformFeePct: number;
  minWithdrawalNgn: number;
  withdrawalFeeNgn: number;
  payoutScheduleNote: string;
  allowNewCreators: boolean;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'platformSettings', 'config'), {
      platformFeePct: Math.max(0, Math.min(30, Number(settings.platformFeePct))),
      minWithdrawalNgn: Math.max(500, Math.round(Number(settings.minWithdrawalNgn))),
      withdrawalFeeNgn: Math.max(0, Math.min(50000, Math.round(Number(settings.withdrawalFeeNgn)))),
      payoutScheduleNote: settings.payoutScheduleNote.slice(0, 300),
      currency: 'NGN',
      allowNewCreators: Boolean(settings.allowNewCreators),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platformSettings/config');
  }
}

// ---------- Notifications ----------
export async function fetchUserNotifications(userId: string): Promise<AppNotification[]> {
  try {
    const q = query(collection(db, 'notifications'), where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AppNotification)
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch {
    return [];
  }
}

export async function pushNotification(payload: {
  userId: string;
  title: string;
  body: string;
  category: AppNotification['category'];
}): Promise<void> {
  const id = `ntf_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      userId: payload.userId,
      title: payload.title.slice(0, 120),
      body: payload.body.slice(0, 500),
      category: payload.category,
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-blocking notification write
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { isRead: true });
  } catch {
    // non-blocking
  }
}

// ---------- Storefronts ----------
export async function fetchPublishedStores(): Promise<Storefront[]> {
  try {
    const q = query(collection(db, 'stores'), where('isPublished', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Storefront);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'stores');
  }
}

export async function fetchUserStore(ownerId: string): Promise<Storefront | null> {
  try {
    const q = query(collection(db, 'stores'), where('ownerId', '==', ownerId), limit(1));
    const snap = await getDocs(q);
    return snap.empty ? null : (snap.docs[0].data() as Storefront);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'stores');
  }
}

export async function fetchStoreBySlug(slug: string): Promise<Storefront | null> {
  try {
    const snap = await getDoc(doc(db, 'stores', slug));
    return snap.exists() ? (snap.data() as Storefront) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `stores/${slug}`);
  }
}

export async function saveStorefront(
  existingStore: Storefront | null,
  data: {
    slug: string;
    ownerId: string;
    name: string;
    tagline: string;
    bio: string;
    category: string;
    accentColor: string;
    bannerUrl?: string;
    logoUrl?: string;
    socialTwitter?: string;
    socialInstagram?: string;
    themeStyle?: string;
    isPublished: boolean;
  }
): Promise<Storefront> {
  const ref = doc(db, 'stores', data.slug);
  try {
    if (!existingStore) {
      const check = await getDoc(ref);
      if (check.exists()) {
        throw new Error('That storefront URL handle is already taken. Try another slug.');
      }
      await setDoc(ref, {
        slug: data.slug,
        ownerId: data.ownerId,
        name: data.name.trim().slice(0, 80),
        tagline: data.tagline.trim().slice(0, 140),
        bio: data.bio.trim().slice(0, 1200),
        category: data.category.trim().slice(0, 60),
        accentColor: /^#[0-9A-Fa-f]{6}$/.test(data.accentColor) ? data.accentColor : '#6D28D9',
        bannerUrl: (data.bannerUrl || '').trim().slice(0, 500),
        logoUrl: (data.logoUrl || '').trim().slice(0, 500),
        socialTwitter: (data.socialTwitter || '').trim().slice(0, 120),
        socialInstagram: (data.socialInstagram || '').trim().slice(0, 120),
        themeStyle: (data.themeStyle || 'editorial').slice(0, 40),
        isPublished: data.isPublished,
        totalSalesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: data.name.trim().slice(0, 80),
        tagline: data.tagline.trim().slice(0, 140),
        bio: data.bio.trim().slice(0, 1200),
        category: data.category.trim().slice(0, 60),
        accentColor: /^#[0-9A-Fa-f]{6}$/.test(data.accentColor) ? data.accentColor : '#6D28D9',
        bannerUrl: (data.bannerUrl || '').trim().slice(0, 500),
        logoUrl: (data.logoUrl || '').trim().slice(0, 500),
        socialTwitter: (data.socialTwitter || '').trim().slice(0, 120),
        socialInstagram: (data.socialInstagram || '').trim().slice(0, 120),
        themeStyle: (data.themeStyle || 'editorial').slice(0, 40),
        isPublished: data.isPublished,
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(ref);
    return fresh.data() as Storefront;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already taken')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `stores/${data.slug}`);
  }
}

// ---------- Products ----------
export async function fetchPublishedProducts(): Promise<Product[]> {
  try {
    const q = query(collection(db, 'products'), where('status', '==', 'published'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Product);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'products');
  }
}

export async function fetchSellerProducts(ownerId: string): Promise<Product[]> {
  try {
    const q = query(collection(db, 'products'), where('ownerId', '==', ownerId), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Product);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'products');
  }
}

export async function fetchStoreProducts(storeSlug: string): Promise<Product[]> {
  try {
    const q = query(
      collection(db, 'products'),
      where('storeSlug', '==', storeSlug),
      where('status', '==', 'published'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Product);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'products');
  }
}

export async function saveProduct(
  existingId: string | null,
  data: Omit<Product, 'id' | 'salesCount' | 'createdAt' | 'updatedAt'>
): Promise<Product> {
  const id = existingId || `prod_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const ref = doc(db, 'products', id);
  const billingInterval = IS_RECURRING_TYPE(data.type)
    ? data.billingInterval === 'one_time'
      ? 'monthly'
      : data.billingInterval
    : 'one_time';
  try {
    const body = {
      storeName: data.storeName.slice(0, 80),
      title: data.title.trim().slice(0, 140),
      description: data.description.trim().slice(0, 4000),
      type: data.type,
      category: data.category.slice(0, 60),
      priceNgn: Math.max(0, Math.round(data.priceNgn)),
      compareAtPriceNgn: Math.max(0, Math.round(data.compareAtPriceNgn || 0)),
      billingInterval,
      coverImageUrl: (data.coverImageUrl || '').trim().slice(0, 500),
      fileId: (data.fileId || '').trim().slice(0, 128),
      fileName: (data.fileName || '').trim().slice(0, 240),
      fileSizeBytes: Math.max(0, Math.round(data.fileSizeBytes || 0)),
      fileMimeType: (data.fileMimeType || '').trim().slice(0, 120),
      externalDeliveryUrl: (data.externalDeliveryUrl || '').trim().slice(0, 500),
      deliveryInstructions: (data.deliveryInstructions || '').trim().slice(0, 1500),
      orderBumpText: (data.orderBumpText || '').trim().slice(0, 300),
      featured: Boolean(data.featured),
      variationsSummary: (data.variationsSummary || '').trim().slice(0, 500),
      affiliateEnabled: Boolean(data.affiliateEnabled),
      affiliateCommissionPct: Math.max(0, Math.min(70, Math.round(data.affiliateCommissionPct || 0))),
      status: data.status,
    };

    if (!existingId) {
      await setDoc(ref, {
        id,
        ownerId: data.ownerId,
        storeSlug: data.storeSlug,
        ...body,
        salesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...body,
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(ref);
    return fresh.data() as Product;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${id}`);
  }
}

export async function removeProduct(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

// ---------- Course Modules ----------
export async function fetchCourseModules(
  productId: string,
  includeLocked: boolean
): Promise<CourseModule[]> {
  try {
    const col = collection(db, 'products', productId, 'modules');
    const q = includeLocked
      ? query(col, limit(50))
      : query(col, where('isFreePreview', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as CourseModule)
      .sort((a, b) => a.orderIndex - b.orderIndex);
  } catch {
    return [];
  }
}

export async function saveCourseModule(
  productId: string,
  ownerId: string,
  data: {
    id?: string;
    title: string;
    contentType: 'video_url' | 'article' | 'file';
    videoUrl?: string;
    bodyText?: string;
    fileId?: string;
    fileName?: string;
    durationMinutes: number;
    orderIndex: number;
    isFreePreview: boolean;
  }
): Promise<void> {
  const id = data.id || `mod_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const ref = doc(db, 'products', productId, 'modules', id);
  try {
    if (!data.id) {
      await setDoc(ref, {
        id,
        productId,
        ownerId,
        title: data.title.trim().slice(0, 140),
        contentType: data.contentType,
        videoUrl: (data.videoUrl || '').trim().slice(0, 500),
        bodyText: (data.bodyText || '').trim().slice(0, 5000),
        fileId: (data.fileId || '').trim().slice(0, 128),
        fileName: (data.fileName || '').trim().slice(0, 240),
        durationMinutes: Math.max(0, Math.round(data.durationMinutes || 0)),
        orderIndex: Math.max(0, Math.round(data.orderIndex || 0)),
        isFreePreview: Boolean(data.isFreePreview),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: data.title.trim().slice(0, 140),
        contentType: data.contentType,
        videoUrl: (data.videoUrl || '').trim().slice(0, 500),
        bodyText: (data.bodyText || '').trim().slice(0, 5000),
        fileId: (data.fileId || '').trim().slice(0, 128),
        fileName: (data.fileName || '').trim().slice(0, 240),
        durationMinutes: Math.max(0, Math.round(data.durationMinutes || 0)),
        orderIndex: Math.max(0, Math.round(data.orderIndex || 0)),
        isFreePreview: Boolean(data.isFreePreview),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${productId}/modules/${id}`);
  }
}

export async function deleteCourseModule(productId: string, moduleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId, 'modules', moduleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}/modules/${moduleId}`);
  }
}

// ---------- Coupons ----------
export async function fetchSellerCoupons(ownerId: string): Promise<Coupon[]> {
  try {
    const q = query(collection(db, 'coupons'), where('ownerId', '==', ownerId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Coupon);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coupons');
  }
}

export async function lookupActiveCoupon(storeSlug: string, rawCode: string): Promise<Coupon | null> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
  if (!code) return null;
  try {
    const q = query(
      collection(db, 'coupons'),
      where('storeSlug', '==', storeSlug),
      where('code', '==', code),
      where('isActive', '==', true),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const c = snap.docs[0].data() as Coupon;
    if (c.maxUses > 0 && c.usedCount >= c.maxUses) return null;
    if (c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()) return null;
    return c;
  } catch {
    return null;
  }
}

export async function createCoupon(data: {
  ownerId: string;
  storeSlug: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderNgn: number;
  maxUses: number;
  productId: string;
  expiresAt?: string;
}): Promise<void> {
  const cleanCode = data.code.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '').slice(0, 32);
  const id = `cpn_${data.ownerId.slice(0, 8)}_${cleanCode}`;
  try {
    await setDoc(doc(db, 'coupons', id), {
      id,
      ownerId: data.ownerId,
      storeSlug: data.storeSlug,
      code: cleanCode,
      discountType: data.discountType,
      discountValue: Math.max(1, Math.round(data.discountValue)),
      minOrderNgn: Math.max(0, Math.round(data.minOrderNgn || 0)),
      maxUses: Math.max(0, Math.round(data.maxUses || 0)),
      usedCount: 0,
      productId: data.productId || '',
      isActive: true,
      expiresAt: (data.expiresAt || '').slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `coupons/${id}`);
  }
}

export async function toggleCouponStatus(couponId: string, isActive: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'coupons', couponId), { isActive, updatedAt: serverTimestamp() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coupons/${couponId}`);
  }
}

export async function removeCoupon(couponId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coupons', couponId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coupons/${couponId}`);
  }
}

// ---------- Campaigns ----------
export async function fetchSellerCampaigns(ownerId: string): Promise<SalesCampaign[]> {
  try {
    const q = query(collection(db, 'campaigns'), where('ownerId', '==', ownerId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SalesCampaign);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'campaigns');
  }
}

export async function createCampaign(data: {
  ownerId: string;
  storeSlug: string;
  title: string;
  discountNote: string;
  productId?: string;
  couponCode?: string;
  startDate: string;
  endDate: string;
}): Promise<void> {
  const id = `cmp_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  try {
    await setDoc(doc(db, 'campaigns', id), {
      id,
      ownerId: data.ownerId,
      storeSlug: data.storeSlug,
      title: data.title.trim().slice(0, 120),
      discountNote: data.discountNote.trim().slice(0, 300),
      productId: (data.productId || '').slice(0, 128),
      couponCode: (data.couponCode || '').trim().toUpperCase().slice(0, 32),
      startDate: data.startDate.slice(0, 40),
      endDate: data.endDate.slice(0, 40),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `campaigns/${id}`);
  }
}

export async function toggleCampaign(id: string, isActive: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'campaigns', id), { isActive, updatedAt: serverTimestamp() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `campaigns/${id}`);
  }
}

export async function removeCampaign(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'campaigns', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `campaigns/${id}`);
  }
}

// ---------- Affiliate Links ----------
export async function fetchMyAffiliateLinks(affiliateId: string): Promise<AffiliateLink[]> {
  try {
    const q = query(collection(db, 'affiliateLinks'), where('affiliateId', '==', affiliateId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AffiliateLink);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'affiliateLinks');
  }
}

export async function fetchCreatorAffiliates(productOwnerId: string): Promise<AffiliateLink[]> {
  try {
    const q = query(
      collection(db, 'affiliateLinks'),
      where('productOwnerId', '==', productOwnerId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AffiliateLink);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'affiliateLinks');
  }
}

export async function updateAffiliateApproval(
  linkId: string,
  approvalStatus: 'approved' | 'pending' | 'paused'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'affiliateLinks', linkId), {
      approvalStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `affiliateLinks/${linkId}`);
  }
}

export async function createAffiliateLink(
  user: UserProfile,
  product: Product
): Promise<AffiliateLink> {
  const id = `aff_${user.uid.slice(0, 12)}_${product.id.slice(0, 20)}`.replace(/[^a-zA-Z0-9_\-]/g, '');
  const ref = doc(db, 'affiliateLinks', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return existing.data() as AffiliateLink;
    await setDoc(ref, {
      id,
      affiliateId: user.uid,
      affiliateName: user.displayName.slice(0, 100),
      productId: product.id,
      productTitle: product.title.slice(0, 140),
      productOwnerId: product.ownerId,
      storeSlug: product.storeSlug,
      commissionPct: product.affiliateCommissionPct,
      referralCode: user.affiliateCode,
      clicksCount: 0,
      salesCount: 0,
      totalEarnedNgn: 0,
      approvalStatus: 'approved',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const fresh = await getDoc(ref);
    return fresh.data() as AffiliateLink;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `affiliateLinks/${id}`);
  }
}

export async function lookupAffiliateLink(
  productId: string,
  referralCode: string
): Promise<AffiliateLink | null> {
  const code = referralCode.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
  if (!code) return null;
  try {
    const q = query(
      collection(db, 'affiliateLinks'),
      where('productId', '==', productId),
      where('referralCode', '==', code),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const link = snap.docs[0].data() as AffiliateLink;
    if (link.approvalStatus === 'paused') return null;
    return link;
  } catch {
    return null;
  }
}

export async function recordAffiliateClick(linkId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'affiliateLinks', linkId), {
      clicksCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-blocking
  }
}

// ---------- Reviews ----------
export async function fetchProductReviews(productId: string): Promise<ProductReview[]> {
  try {
    const q = query(collection(db, 'reviews'), where('productId', '==', productId), limit(30));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ProductReview)
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch {
    return [];
  }
}

export async function submitProductReview(payload: {
  productId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
}): Promise<void> {
  const id = `rev_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  try {
    await setDoc(doc(db, 'reviews', id), {
      id,
      productId: payload.productId,
      userId: payload.userId,
      userName: payload.userName.slice(0, 100),
      rating: Math.max(1, Math.min(5, Math.round(payload.rating))),
      comment: payload.comment.trim().slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reviews/${id}`);
  }
}

// ---------- Help Tickets ----------
export async function fetchUserHelpTickets(userId: string): Promise<HelpTicket[]> {
  try {
    const q = query(collection(db, 'helpTickets'), where('userId', '==', userId), limit(30));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as HelpTicket)
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch {
    return [];
  }
}

export async function createHelpTicket(payload: {
  userId: string;
  userEmail: string;
  subject: string;
  message: string;
}): Promise<void> {
  const id = `tkt_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  try {
    await setDoc(doc(db, 'helpTickets', id), {
      id,
      userId: payload.userId,
      userEmail: payload.userEmail,
      subject: payload.subject.trim().slice(0, 140),
      message: payload.message.trim().slice(0, 2000),
      status: 'open',
      adminReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `helpTickets/${id}`);
  }
}

// ---------- Orders, Enrollments & Subscriptions ----------
export async function fetchBuyerOrders(buyerId: string): Promise<Order[]> {
  try {
    const q = query(collection(db, 'orders'), where('buyerId', '==', buyerId), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function fetchSellerOrders(sellerId: string): Promise<Order[]> {
  try {
    const q = query(collection(db, 'orders'), where('sellerId', '==', sellerId), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function fetchAffiliateOrders(affiliateId: string): Promise<Order[]> {
  try {
    const q = query(collection(db, 'orders'), where('affiliateId', '==', affiliateId), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function fetchBuyerSubscriptions(buyerId: string): Promise<SubscriptionRecord[]> {
  try {
    const q = query(collection(db, 'subscriptions'), where('buyerId', '==', buyerId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SubscriptionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'subscriptions');
  }
}

export async function fetchSellerSubscriptions(sellerId: string): Promise<SubscriptionRecord[]> {
  try {
    const q = query(collection(db, 'subscriptions'), where('sellerId', '==', sellerId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SubscriptionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'subscriptions');
  }
}

export async function cancelSubscription(subId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'subscriptions', subId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `subscriptions/${subId}`);
  }
}

export async function checkUserEnrolled(buyerId: string, productId: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'enrollments', `${buyerId}_${productId}`));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function createPendingOrder(
  orderData: Omit<Order, 'createdAt' | 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'orders', orderData.id), {
      ...orderData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${orderData.id}`);
  }
}

export async function finalizePaidOrder(params: {
  order: Order;
  isNewOrder: boolean;
  flutterwaveTxId?: string;
  verificationSignature?: string;
  downloadToken?: string;
  couponId?: string;
  affiliateLinkId?: string;
}): Promise<void> {
  const { order, isNewOrder, flutterwaveTxId, verificationSignature, downloadToken, couponId, affiliateLinkId } =
    params;
  const batch = writeBatch(db);
  const orderRef = doc(db, 'orders', order.id);

  if (isNewOrder) {
    batch.set(orderRef, {
      ...order,
      flutterwaveTxId: flutterwaveTxId || '',
      verificationSignature: verificationSignature || '',
      downloadToken: downloadToken || '',
      paymentStatus: 'paid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(orderRef, {
      flutterwaveTxId: flutterwaveTxId || '',
      verificationSignature: verificationSignature || '',
      downloadToken: downloadToken || '',
      paymentStatus: 'paid',
      updatedAt: serverTimestamp(),
    });
  }

  const enrollmentId = `${order.buyerId}_${order.productId}`;
  batch.set(doc(db, 'enrollments', enrollmentId), {
    id: enrollmentId,
    buyerId: order.buyerId,
    productId: order.productId,
    orderId: order.id,
    completedModulesCount: 0,
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'products', order.productId), {
    salesCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'stores', order.storeSlug), {
    totalSalesCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  if (couponId) {
    batch.update(doc(db, 'coupons', couponId), {
      usedCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  if (affiliateLinkId && order.affiliateCommissionNgn > 0) {
    batch.update(doc(db, 'affiliateLinks', affiliateLinkId), {
      salesCount: increment(1),
      totalEarnedNgn: increment(order.affiliateCommissionNgn),
      updatedAt: serverTimestamp(),
    });
  }

  if (IS_RECURRING_TYPE(order.productType) && order.billingInterval !== 'one_time') {
    const start = new Date();
    const end = new Date(start);
    if (order.billingInterval === 'monthly') end.setMonth(end.getMonth() + 1);
    else if (order.billingInterval === 'quarterly') end.setMonth(end.getMonth() + 3);
    else end.setFullYear(end.getFullYear() + 1);

    const subId = `sub_${order.id}`.slice(0, 120);
    batch.set(doc(db, 'subscriptions', subId), {
      id: subId,
      buyerId: order.buyerId,
      sellerId: order.sellerId,
      productId: order.productId,
      productTitle: order.productTitle,
      storeSlug: order.storeSlug,
      orderId: order.id,
      billingInterval: order.billingInterval,
      priceNgn: order.finalAmountNgn,
      status: 'active',
      currentPeriodStart: start.toISOString(),
      currentPeriodEnd: end.toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
  }
}

export async function markOrderFailed(orderId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      paymentStatus: 'failed',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

// ---------- Withdrawals ----------
export async function fetchUserWithdrawals(userId: string): Promise<Withdrawal[]> {
  try {
    const q = query(collection(db, 'withdrawals'), where('userId', '==', userId), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Withdrawal)
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'withdrawals');
  }
}

export async function createWithdrawalRequest(payload: {
  userId: string;
  userName: string;
  source: 'seller' | 'affiliate';
  amountNgn: number;
  feeNgn: number;
  bankAccountId?: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}): Promise<Withdrawal> {
  const id = `wd_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const gross = Math.round(payload.amountNgn);
  const fee = Math.max(0, Math.round(payload.feeNgn));
  const net = Math.max(0, gross - fee);
  try {
    await setDoc(doc(db, 'withdrawals', id), {
      id,
      userId: payload.userId,
      userName: payload.userName.slice(0, 100),
      source: payload.source,
      amountNgn: gross,
      feeNgn: fee,
      netAmountNgn: net,
      bankAccountId: (payload.bankAccountId || '').slice(0, 128),
      bankCode: payload.bankCode.slice(0, 20),
      bankName: payload.bankName.slice(0, 100),
      accountNumber: payload.accountNumber.slice(0, 20),
      accountName: payload.accountName.slice(0, 120),
      status: 'pending',
      adminNote: '',
      transferReference: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(doc(db, 'withdrawals', id));
    return snap.data() as Withdrawal;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `withdrawals/${id}`);
  }
}

// ---------- Admin Queries ----------
export async function fetchAdminOverview() {
  try {
    const [usersSnap, storesSnap, productsSnap, ordersSnap, withdrawalsSnap, ticketsSnap, affSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'users'), limit(120))),
        getDocs(query(collection(db, 'stores'), limit(120))),
        getDocs(query(collection(db, 'products'), limit(120))),
        getDocs(query(collection(db, 'orders'), limit(150))),
        getDocs(query(collection(db, 'withdrawals'), limit(120))),
        getDocs(query(collection(db, 'helpTickets'), limit(60))),
        getDocs(query(collection(db, 'affiliateLinks'), limit(100))),
      ]);
    return {
      users: usersSnap.docs.map((d) => d.data() as UserProfile),
      stores: storesSnap.docs.map((d) => d.data() as Storefront),
      products: productsSnap.docs.map((d) => d.data() as Product),
      orders: ordersSnap.docs.map((d) => d.data() as Order),
      withdrawals: withdrawalsSnap.docs.map((d) => d.data() as Withdrawal),
      tickets: ticketsSnap.docs.map((d) => d.data() as HelpTicket),
      affiliates: affSnap.docs.map((d) => d.data() as AffiliateLink),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_overview');
  }
}

export async function updateWithdrawalStatus(
  withdrawalId: string,
  status: WithdrawalStatus,
  adminNote: string,
  transferReference: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'withdrawals', withdrawalId), {
      status,
      adminNote: adminNote.slice(0, 500),
      transferReference: transferReference.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }
}

export async function adminToggleProductStatus(
  productId: string,
  status: 'published' | 'archived'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'products', productId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function adminMarkOrderRefunded(orderId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      paymentStatus: 'refunded',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function adminResolveTicket(ticketId: string, adminReply: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'helpTickets', ticketId), {
      status: 'resolved',
      adminReply: adminReply.slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `helpTickets/${ticketId}`);
  }
}
