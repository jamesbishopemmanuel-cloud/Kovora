import { supabase } from './supabase-data';

async function getAuthHeaders(): Promise<HeadersInit> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Please sign in first.');
  return { Authorization: `Bearer ${data.session.access_token}` };
}

export interface PaymentGatewayStatus {
  flutterwaveConfigured: boolean;
  hasPublicKey: boolean;
  webhookConfigured: boolean;
  payoutsEnabled: boolean;
  currency: 'NGN';
  supportedCurrencies: string[];
}

export interface ExchangeRates {
  base: 'NGN';
  rates: Record<string, number>;
  fetchedAt: number;
  live: boolean;
}

export async function fetchPaymentStatus(): Promise<PaymentGatewayStatus> {
  const res = await fetch('/api/payments/status');
  if (!res.ok) {
    return {
      flutterwaveConfigured: false,
      hasPublicKey: false,
      webhookConfigured: false,
      payoutsEnabled: false,
      currency: 'NGN',
      supportedCurrencies: ['NGN'],
    };
  }
  return (await res.json()) as PaymentGatewayStatus;
}

export async function fetchExchangeRates(): Promise<ExchangeRates> {
  try {
    const res = await fetch('/api/rates');
    if (res.ok) return (await res.json()) as ExchangeRates;
  } catch {
    // ignore
  }
  return { base: 'NGN', rates: { NGN: 1 }, fetchedAt: Date.now(), live: false };
}

export async function uploadProductFile(file: File): Promise<{
  fileId: string;
  fileName: string;
  fileSizeBytes: number;
  fileMimeType: string;
}> {
  const headers = await getAuthHeaders();
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/files/upload', {
    method: 'POST',
    headers,
    body: form,
  });
  const data = (await res.json()) as {
    error?: string;
    fileId: string;
    fileName: string;
    fileSizeBytes: number;
    fileMimeType: string;
  };
  if (!res.ok) throw new Error(data.error || 'File upload failed.');
  return data;
}

export async function listMyUploadedFiles(): Promise<
  { fileId: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: string }[]
> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/files', { headers });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    files?: { fileId: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: string }[];
  };
  return data.files || [];
}

export async function requestFreeDownloadTicket(fileId: string): Promise<string> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/files/free-grant', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId }),
  });
  const data = (await res.json()) as { error?: string; downloadToken?: string };
  if (!res.ok || !data.downloadToken) {
    throw new Error(data.error || 'Could not generate download access.');
  }
  return data.downloadToken;
}

export async function downloadProtectedFile(
  fileId: string,
  fileName: string,
  downloadToken?: string
): Promise<void> {
  const headers = await getAuthHeaders();
  const qs = downloadToken ? `?token=${encodeURIComponent(downloadToken)}` : '';
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}${qs}`, { headers });
  if (!res.ok) {
    let msg = 'Download failed.';
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) msg = err.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'download';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function initializeFlutterwavePayment(payload: {
  txRef: string;
  amountNgn: number;
  customerEmail: string;
  customerName: string;
  productTitle: string;
  productId: string;
  storeSlug: string;
  redirectUrl: string;
}): Promise<{ paymentLink: string; txRef: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/flutterwave/initialize', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { error?: string; paymentLink?: string; txRef?: string };
  if (!res.ok || !data.paymentLink) {
    throw new Error(data.error || 'Could not initialize Flutterwave payment.');
  }
  return { paymentLink: data.paymentLink, txRef: data.txRef || payload.txRef };
}

export async function verifyFlutterwaveTransaction(payload: {
  transactionId: string;
  txRef: string;
  expectedAmountNgn: number;
  fileId?: string;
}): Promise<{
  verified: boolean;
  flutterwaveTxId: string;
  amountNgn: number;
  currency: string;
  verificationSignature: string;
  downloadToken: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/flutterwave/verify', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    error?: string;
    verified?: boolean;
    flutterwaveTxId?: string;
    amountNgn?: number;
    currency?: string;
    verificationSignature?: string;
    downloadToken?: string;
  };
  if (!res.ok || !data.verified || !data.verificationSignature) {
    throw new Error(data.error || 'Payment verification failed.');
  }
  return {
    verified: true,
    flutterwaveTxId: data.flutterwaveTxId || payload.transactionId,
    amountNgn: data.amountNgn || payload.expectedAmountNgn,
    currency: data.currency || 'NGN',
    verificationSignature: data.verificationSignature,
    downloadToken: data.downloadToken || '',
  };
}

export async function fetchNigerianBanks(): Promise<{ id: number; code: string; name: string }[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/flutterwave/banks', { headers });
  const data = (await res.json()) as {
    error?: string;
    banks?: { id: number; code: string; name: string }[];
  };
  if (!res.ok) throw new Error(data.error || 'Unable to fetch banks.');
  return data.banks || [];
}

export async function resolveBankAccount(
  accountNumber: string,
  bankCode: string
): Promise<{ accountNumber: string; accountName: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/flutterwave/resolve-account', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountNumber, bankCode }),
  });
  const data = (await res.json()) as {
    error?: string;
    accountNumber?: string;
    accountName?: string;
  };
  if (!res.ok || !data.accountName) {
    throw new Error(data.error || 'Unable to verify bank account.');
  }
  return {
    accountNumber: data.accountNumber || accountNumber,
    accountName: data.accountName,
  };
}

export async function initiateAdminTransfer(payload: {
  withdrawalId: string;
  bankCode: string;
  accountNumber: string;
  amountNgn: number;
  narration: string;
  reference: string;
}): Promise<{ transferId: string; status: string; reference: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/flutterwave/initiate-transfer', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    error?: string;
    transferId?: string;
    status?: string;
    reference?: string;
  };
  if (!res.ok || !data.reference) {
    throw new Error(data.error || 'Transfer initiation failed.');
  }
  return {
    transferId: data.transferId || '',
    status: data.status || 'processing',
    reference: data.reference,
  };
}

export async function initiateAdminRefund(
  transactionId: string,
  amountNgn?: number
): Promise<{ refunded: boolean; refundId: string; status: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/flutterwave/refund', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ transactionId, amountNgn }),
  });
  const data = (await res.json()) as {
    error?: string;
    refunded?: boolean;
    refundId?: string;
    status?: string;
  };
  if (!res.ok || !data.refunded) {
    throw new Error(data.error || 'Refund failed.');
  }
  return {
    refunded: true,
    refundId: data.refundId || '',
    status: data.status || 'completed',
  };
}
