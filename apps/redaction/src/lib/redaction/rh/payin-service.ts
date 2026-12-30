import { randomUUID } from 'node:crypto';
import { db } from './database';

async function withRhClient<T>(fn: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}
import {
  checkMaishaPayTransaction,
  initializeMaishaPayCardPayin,
  initializeMaishaPayMobileMoneyPayin,
  maishapayCallbackBaseUrl,
  maishapayGatewayMode,
  maishapayNetworkForProvider,
  normalizeDrcE164Msisdn,
} from './maishapay';
import {
  getMaishaPayCredentialsForMode,
  resolveMaishaPaySettings,
  type PayinGatewayProvider,
} from './maishapay-settings';
import {
  checkPawaPayDeposit,
  initializePawaPayDeposit,
  normalizeDrcPawaPayMsisdn,
  pawapayCorrespondentForProvider,
  sanitizePawaPayCustomerMessage,
} from './pawapay';
import {
  getActivePayinProvider,
  getPawaPayCredentialsForMode,
  resolvePawaPaySettings,
} from './pawapay-settings';
import {
  checkCryptomusPayment,
  createCryptomusPayment,
  cryptomusCallbackBaseUrl,
  cryptomusCurrencyAndNetworkForProvider,
  formatUsdDecimalFromMinor,
  verifyCryptomusWebhookSignature,
} from './cryptomus';
import { resolveCryptomusSettings } from './cryptomus-settings';
import {
  checkKotaniPayDeposit,
  initializeKotaniPayDeposit,
  kotanipayNetworkForProvider,
  mapKotaniPayStatus,
  normalizeDrcKotaniPhone,
  verifyKotaniPayWebhookSignature,
} from './kotanipay';
import {
  getKotaniPayCredentialsForMode,
  resolveKotaniPaySettings,
} from './kotanipay-settings';
import { formatMinorToDecimalString } from './saspay';
import type { RhCurrency } from './money';

export type PayinSource = 'soutenir' | 'admin_rh';
export type PayinChannel = 'MOBILEMONEY' | 'CARD' | 'CRYPTO';
export type PayinStatus = 'pending' | 'paid' | 'failed';

export interface PayinTransactionView {
  id: string;
  reference: string;
  provider: string;
  gatewayMode: 0 | 1;
  source: PayinSource;
  channel: PayinChannel;
  operator: string;
  currency: RhCurrency;
  amountMinor: number;
  phone: string;
  customerName: string;
  customerEmail: string;
  motif: string;
  providerTxId: string | null;
  paymentPageUrl: string | null;
  status: PayinStatus;
  providerStatus: string | null;
  errorMessage: string | null;
  feeMinor: number | null;
  totalMinor: number | null;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
}

interface PayinRow {
  id: string;
  reference: string;
  provider: string;
  gateway_mode: number;
  source: PayinSource;
  channel: PayinChannel;
  operator: string;
  currency: RhCurrency;
  amount_minor: string | number;
  phone: string;
  customer_name: string;
  customer_email: string;
  motif: string;
  provider_tx_id: string | null;
  payment_page_url: string | null;
  status: PayinStatus;
  provider_status: string | null;
  provider_error: string | null;
  fee_minor: string | number | null;
  total_minor: string | number | null;
  created_at: string | Date;
  updated_at: string | Date;
  paid_at: string | Date | null;
}

function rowToView(row: PayinRow, maskSensitive = false): PayinTransactionView {
  const maskedPhone = maskSensitive && row.phone.length > 6
    ? `${row.phone.slice(0, 6)}•••${row.phone.slice(-2)}`
    : row.phone;
  return {
    id: row.id,
    reference: row.reference,
    provider: row.provider,
    gatewayMode: row.gateway_mode === 1 ? 1 : 0,
    source: row.source,
    channel: row.channel,
    operator: row.operator,
    currency: row.currency,
    amountMinor: Number(row.amount_minor),
    phone: maskedPhone,
    customerName: maskSensitive ? '' : row.customer_name,
    customerEmail: maskSensitive ? '' : row.customer_email,
    motif: row.motif,
    providerTxId: row.provider_tx_id,
    paymentPageUrl: row.payment_page_url,
    status: row.status,
    providerStatus: row.provider_status,
    errorMessage: row.status === 'failed'
      ? (maskSensitive ? 'Le paiement n’a pas abouti. Veuillez vérifier votre solde ou réessayer.' : (row.provider_error || 'Paiement refusé'))
      : null,
    feeMinor: row.fee_minor !== null ? Number(row.fee_minor) : null,
    totalMinor: row.total_minor !== null ? Number(row.total_minor) : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
  };
}

export interface CreatePayinInput {
  provider?: PayinGatewayProvider;
  source: PayinSource;
  channel: PayinChannel;
  operator?: string;
  currency: RhCurrency;
  amountMinor: number;
  phone?: string;
  customerName?: string;
  customerEmail?: string;
  motif?: string;
  actorEmail?: string;
}

export interface CreatePayinResult {
  ok: boolean;
  payin?: PayinTransactionView;
  error?: string;
  httpStatus: number;
}

export interface PublicPayinGatewayStatus {
  available: boolean;
  provider: PayinGatewayProvider;
  mode: 'sandbox' | 'live';
  currencies: RhCurrency[];
  operators: Array<{ id: string; label: string }>;
  cardEnabled: boolean;
}

export async function getPublicPayinGatewayStatus(): Promise<PublicPayinGatewayStatus> {
  const provider = await getActivePayinProvider().catch(() => 'maishapay' as const);
  if (provider === 'kotanipay') {
    const kp = await resolveKotaniPaySettings().catch(() => null);
    const available = Boolean(kp && kp.payinEnabled && kp.publicSupportPayinEnabled && kp.apiKey && kp.walletId);
    return {
      available,
      provider: 'kotanipay',
      mode: kp?.mode ?? 'sandbox',
      currencies: ['USD', 'CDF'],
      operators: [
        { id: 'airtel', label: 'Airtel Money' },
        { id: 'mpesa', label: 'M-Pesa (Vodacom)' },
        { id: 'orange', label: 'Orange Money' },
      ],
      cardEnabled: false,
    };
  }
  if (provider === 'cryptomus') {
    const cm = await resolveCryptomusSettings().catch(() => null);
    const available = Boolean(
      cm && cm.payinEnabled && cm.publicSupportPayinEnabled && cm.merchantUuid && cm.paymentApiKey,
    );
    return {
      available,
      provider: 'cryptomus',
      mode: 'live',
      currencies: ['USD', 'CDF'],
      operators: [
        { id: 'usdt_trc20', label: 'USDT (TRC-20)' },
        { id: 'usdt_bep20', label: 'USDT (BEP-20)' },
        { id: 'btc', label: 'Bitcoin (BTC)' },
        { id: 'eth', label: 'Ethereum (ETH)' },
      ],
      cardEnabled: false,
    };
  }
  if (provider === 'pawapay') {
    const pp = await resolvePawaPaySettings().catch(() => null);
    const available = Boolean(pp && pp.payinEnabled && pp.publicSupportPayinEnabled && pp.apiToken);
    return {
      available,
      provider: 'pawapay',
      mode: pp?.mode ?? 'sandbox',
      currencies: ['USD', 'CDF'],
      operators: [
        { id: 'airtel', label: 'Airtel Money' },
        { id: 'mpesa', label: 'M-Pesa (Vodacom)' },
        { id: 'orange', label: 'Orange Money' },
      ],
      cardEnabled: false,
    };
  }

  const mp = await resolveMaishaPaySettings().catch(() => null);
  const available = Boolean(
    mp && mp.payinEnabled && mp.publicSupportPayinEnabled && mp.publicApiKey && mp.secretApiKey,
  );
  return {
    available,
    provider: 'maishapay',
    mode: mp?.mode ?? 'sandbox',
    currencies: ['USD', 'CDF'],
    operators: [
      { id: 'airtel', label: 'Airtel Money' },
      { id: 'mpesa', label: 'M-Pesa (Vodacom)' },
      { id: 'orange', label: 'Orange Money' },
      { id: 'africell', label: 'Africell Money' },
    ],
    cardEnabled: available,
  };
}

function cleanText(raw: unknown, max: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, max) : fallback;
}

async function createAndStartPawaPayPayin(input: CreatePayinInput): Promise<CreatePayinResult> {
  const settings = await resolvePawaPaySettings();
  if (!settings || !settings.apiToken) {
    return { ok: false, httpStatus: 503, error: 'pawaPay n’est pas encore configuré.' };
  }
  if (!settings.payinEnabled) {
    return { ok: false, httpStatus: 503, error: 'Les encaissements pawaPay sont désactivés.' };
  }
  if (input.source === 'soutenir' && !settings.publicSupportPayinEnabled) {
    return { ok: false, httpStatus: 503, error: 'Le paiement Mobile Money direct sur Soutenir est désactivé.' };
  }
  if (input.channel === 'CARD') {
    return { ok: false, httpStatus: 400, error: 'pawaPay prend uniquement en charge Mobile Money.' };
  }
  if (input.currency !== 'USD' && input.currency !== 'CDF') {
    return { ok: false, httpStatus: 400, error: 'Devise non supportée (USD ou CDF uniquement).' };
  }

  const amountMinor = Math.round(Number(input.amountMinor));
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return { ok: false, httpStatus: 400, error: 'Montant invalide.' };
  }
  if (input.currency === 'USD' && amountMinor < 50) {
    return { ok: false, httpStatus: 400, error: 'Montant minimum pawaPay : 0,50 USD.' };
  }
  if (input.currency === 'CDF' && amountMinor < 10000) {
    return { ok: false, httpStatus: 400, error: 'Montant minimum pawaPay : 100 CDF.' };
  }

  const correspondent = pawapayCorrespondentForProvider(input.operator ?? '');
  if (!correspondent) {
    return { ok: false, httpStatus: 400, error: 'Opérateur invalide pour pawaPay (Airtel, M-Pesa ou Orange).' };
  }
  const phoneMsisdn = normalizeDrcPawaPayMsisdn(input.phone ?? '');
  if (!phoneMsisdn) {
    return { ok: false, httpStatus: 400, error: 'Numéro Mobile Money congolais invalide (ex. +243990000000 ou 0990000000).' };
  }

  const id = randomUUID();
  const reference = `WAB-PP-${id.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
  const gatewayMode = settings.mode === 'live' ? 1 : 0;
  const customerName = cleanText(input.customerName, 100, input.source === 'soutenir' ? 'Lecteur Wab-infos' : 'Administration RH');
  const customerEmail = cleanText(input.customerEmail, 150, 'soutien@wab-infos.com');
  const motif = cleanText(input.motif, 180, input.source === 'soutenir' ? 'Soutien média Wab-infos' : 'Encaissement pawaPay RH');
  const operatorSlug = (input.operator ?? '').trim().toLowerCase();

  await withRhClient(async (client) => {
    await client.query(
      `INSERT INTO redaction_rh.payin_transactions (
         id, reference, provider, gateway_mode, source, channel, operator,
         currency, amount_minor, phone, customer_name, customer_email, motif,
         provider_tx_id, status, created_by
       ) VALUES ($1::uuid, $2::varchar, 'pawapay', $3::smallint, $4::varchar, 'MOBILEMONEY', $5::varchar, $6::varchar, $7::bigint, $8::varchar, $9::varchar, $10::varchar, $11::varchar, $13::varchar, 'pending', $12::varchar)`,
      [
        id,
        reference,
        gatewayMode,
        input.source,
        operatorSlug,
        input.currency,
        amountMinor,
        phoneMsisdn,
        customerName,
        customerEmail,
        motif,
        cleanText(input.actorEmail, 180, input.source === 'soutenir' ? 'reader' : 'admin'),
        id,
      ],
    );
  });

  const apiResult = await initializePawaPayDeposit(
    { mode: settings.mode, apiToken: settings.apiToken },
    {
      depositId: id,
      amountMinor: BigInt(amountMinor),
      currency: input.currency,
      correspondent,
      phoneMsisdn,
      customerMessage: sanitizePawaPayCustomerMessage(motif, 'Soutien Wab infos'),
    },
  );

  const finalStatus: PayinStatus = apiResult.normalizedStatus;
  const updatedRow = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `UPDATE redaction_rh.payin_transactions
       SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
           status = $3::varchar,
           provider_status = $4::varchar,
           provider_error = $5::varchar,
           paid_at = CASE WHEN $3::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        apiResult.transactionId || id,
        finalStatus,
        apiResult.rawStatus,
        finalStatus === 'failed' ? apiResult.message.slice(0, 490) : null,
      ],
    );
    return res.rows[0];
  });

  if (finalStatus === 'failed') {
    return {
      ok: false,
      httpStatus: 400,
      error: input.source === 'soutenir'
        ? 'Le paiement Mobile Money a été refusé ou n’a pas pu démarrer. Vérifiez le numéro ou l’opérateur.'
        : (apiResult.message || 'Échec d’initiation pawaPay'),
      payin: rowToView(updatedRow, input.source === 'soutenir'),
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    payin: rowToView(updatedRow, input.source === 'soutenir'),
  };
}

export async function createAndStartCryptomusPayin(input: CreatePayinInput): Promise<CreatePayinResult> {
  const settings = await resolveCryptomusSettings();
  if (!settings || !settings.merchantUuid || !settings.paymentApiKey) {
    return { ok: false, httpStatus: 503, error: 'Cryptomus n’est pas encore configuré.' };
  }
  if (!settings.payinEnabled) {
    return { ok: false, httpStatus: 503, error: 'Les dépôts Cryptomus sont désactivés.' };
  }
  if (input.source === 'soutenir' && !settings.publicSupportPayinEnabled) {
    return { ok: false, httpStatus: 503, error: 'Le paiement Crypto sur Soutenir est désactivé.' };
  }
  if (input.currency !== 'USD' && input.currency !== 'CDF') {
    return { ok: false, httpStatus: 400, error: 'Devise non supportée (USD ou CDF uniquement).' };
  }

  const amountMinor = Math.round(Number(input.amountMinor));
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return { ok: false, httpStatus: 400, error: 'Montant invalide.' };
  }

  const usdDecimal = formatUsdDecimalFromMinor(BigInt(amountMinor), input.currency, settings.usdToCdfRate);
  if (Number(usdDecimal) < 1) {
    return { ok: false, httpStatus: 400, error: 'Montant minimum Cryptomus : 1,00 USD.' };
  }

  const id = randomUUID();
  const reference = `WAB-CM-${id.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
  const customerName = cleanText(input.customerName, 100, input.source === 'soutenir' ? 'Lecteur Wab-infos' : 'Administration RH');
  const customerEmail = cleanText(input.customerEmail, 150, 'soutien@wab-infos.com');
  const motif = cleanText(input.motif, 180, input.source === 'soutenir' ? 'Soutien média Wab-infos (Crypto)' : 'Dépôt Cryptomus RH');
  const operatorSlug = cleanText(input.operator, 30, 'crypto').toLowerCase();
  const selectedPair = input.operator
    ? cryptomusCurrencyAndNetworkForProvider(operatorSlug, '', '')
    : { currency: '', network: '' };

  await withRhClient(async (client) => {
    await client.query(
      `INSERT INTO redaction_rh.payin_transactions (
         id, reference, provider, gateway_mode, source, channel, operator,
         currency, amount_minor, phone, customer_name, customer_email, motif,
         status, created_by
       ) VALUES ($1::uuid, $2::varchar, 'cryptomus', 1, $3::varchar, 'CRYPTO', $4::varchar, $5::varchar, $6::bigint, '', $7::varchar, $8::varchar, $9::varchar, 'pending', $10::varchar)`,
      [
        id,
        reference,
        input.source,
        operatorSlug,
        input.currency,
        amountMinor,
        customerName,
        customerEmail,
        motif,
        cleanText(input.actorEmail, 180, input.source === 'soutenir' ? 'reader' : 'admin'),
      ],
    );
  });

  const baseUrl = cryptomusCallbackBaseUrl();
  const apiResult = await createCryptomusPayment(
    { merchantUuid: settings.merchantUuid, paymentApiKey: settings.paymentApiKey },
    {
      orderId: reference,
      amountUsdDecimal: usdDecimal,
      toCurrency: selectedPair.currency || undefined,
      network: selectedPair.network || undefined,
      callbackUrl: `${baseUrl}/api/redaction/rh/payins/webhook/cryptomus`,
      returnUrl: input.source === 'soutenir' ? 'https://wab-infos.com/soutenir' : `${baseUrl}/rh/parametres`,
      successUrl: input.source === 'soutenir' ? 'https://wab-infos.com/soutenir?status=paid' : `${baseUrl}/rh/parametres`,
    },
  );

  const finalStatus: PayinStatus = apiResult.normalizedStatus;
  const updatedRow = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `UPDATE redaction_rh.payin_transactions
       SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
           payment_page_url = COALESCE($3::text, payment_page_url),
           status = $4::varchar,
           provider_status = $5::varchar,
           provider_error = $6::varchar,
           paid_at = CASE WHEN $4::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        apiResult.uuid,
        apiResult.paymentUrl,
        finalStatus,
        apiResult.rawStatus,
        finalStatus === 'failed' ? apiResult.message.slice(0, 490) : null,
      ],
    );
    return res.rows[0];
  });

  if (finalStatus === 'failed') {
    return {
      ok: false,
      httpStatus: 400,
      error: input.source === 'soutenir'
        ? 'Impossible de générer la facture Crypto pour le moment.'
        : (apiResult.message || 'Échec création facture Cryptomus'),
      payin: rowToView(updatedRow, input.source === 'soutenir'),
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    payin: rowToView(updatedRow, input.source === 'soutenir'),
  };
}

async function createAndStartKotaniPayPayin(input: CreatePayinInput): Promise<CreatePayinResult> {
  const settings = await resolveKotaniPaySettings();
  if (!settings || !settings.apiKey || !settings.walletId) {
    return { ok: false, httpStatus: 503, error: 'Kotani Pay n’est pas encore configuré.' };
  }
  if (!settings.payinEnabled) {
    return { ok: false, httpStatus: 503, error: 'Les encaissements Kotani Pay sont désactivés.' };
  }
  if (input.source === 'soutenir' && !settings.publicSupportPayinEnabled) {
    return { ok: false, httpStatus: 503, error: 'Le paiement Mobile Money direct sur Soutenir est désactivé.' };
  }
  if (input.channel === 'CARD' || input.channel === 'CRYPTO') {
    return { ok: false, httpStatus: 400, error: 'Kotani Pay prend uniquement en charge Mobile Money.' };
  }
  if (input.currency !== 'USD' && input.currency !== 'CDF') {
    return { ok: false, httpStatus: 400, error: 'Devise non supportée (USD ou CDF uniquement).' };
  }

  const amountMinor = Math.round(Number(input.amountMinor));
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return { ok: false, httpStatus: 400, error: 'Montant invalide.' };
  }
  if (input.currency === 'USD' && amountMinor < 100) {
    return { ok: false, httpStatus: 400, error: 'Montant minimum Kotani Pay : 1,00 USD.' };
  }
  if (input.currency === 'CDF' && amountMinor < 10000) {
    return { ok: false, httpStatus: 400, error: 'Montant minimum Kotani Pay : 100 CDF.' };
  }

  const phoneNumber = normalizeDrcKotaniPhone(input.phone ?? '');
  if (!phoneNumber) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Numéro Mobile Money congolais invalide (ex. +243990000000 ou 0990000000).',
    };
  }

  const operatorSlug = cleanText(input.operator, 30, 'mpesa').toLowerCase();
  const network = kotanipayNetworkForProvider(operatorSlug);
  const id = randomUUID();
  const reference = `WAB-KP-${id.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
  const gatewayMode = settings.mode === 'live' ? 1 : 0;
  const customerName = cleanText(input.customerName, 100, input.source === 'soutenir' ? 'Lecteur Wab-infos' : 'Administration RH');
  const customerEmail = cleanText(input.customerEmail, 150, 'soutien@wab-infos.com');
  const motif = cleanText(input.motif, 180, input.source === 'soutenir' ? 'Soutien média Wab-infos' : 'Encaissement Kotani Pay RH');

  await withRhClient(async (client) => {
    await client.query(
      `INSERT INTO redaction_rh.payin_transactions (
         id, reference, provider, gateway_mode, source, channel, operator,
         currency, amount_minor, phone, customer_name, customer_email, motif,
         provider_tx_id, status, created_by
       ) VALUES ($1::uuid, $2::varchar, 'kotanipay', $3::smallint, $4::varchar, 'MOBILEMONEY', $5::varchar, $6::varchar, $7::bigint, $8::varchar, $9::varchar, $10::varchar, $11::varchar, $13::varchar, 'pending', $12::varchar)`,
      [
        id,
        reference,
        gatewayMode,
        input.source,
        operatorSlug,
        input.currency,
        amountMinor,
        phoneNumber,
        customerName,
        customerEmail,
        motif,
        cleanText(input.actorEmail, 180, input.source === 'soutenir' ? 'reader' : 'admin'),
        reference,
      ],
    );
  });

  const baseUrl = maishapayCallbackBaseUrl();
  const apiResult = await initializeKotaniPayDeposit(
    {
      mode: settings.mode,
      apiKey: settings.apiKey,
      walletId: settings.walletId,
      webhookSecret: settings.webhookSecret,
    },
    {
      phoneNumber,
      countryCode: settings.defaultCountryCode,
      network,
      amountDecimal: formatMinorToDecimalString(BigInt(amountMinor)),
      currency: input.currency,
      referenceId: reference,
      callbackUrl: `${baseUrl}/api/redaction/rh/payins/webhook/kotanipay`,
      customerRedirectUrl: input.source === 'soutenir' ? 'https://wab-infos.com/soutenir' : `${baseUrl}/rh/parametres`,
    },
  );

  const finalStatus: PayinStatus = apiResult.normalizedStatus;
  const updatedRow = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `UPDATE redaction_rh.payin_transactions
       SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
           payment_page_url = COALESCE($3::text, payment_page_url),
           status = $4::varchar,
           provider_status = $5::varchar,
           provider_error = $6::varchar,
           paid_at = CASE WHEN $4::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        apiResult.referenceId || apiResult.providerTxId,
        apiResult.redirectUrl ?? null,
        finalStatus,
        apiResult.rawStatus,
        finalStatus === 'failed' ? (apiResult.error || 'Échec Kotani Pay').slice(0, 490) : null,
      ],
    );
    return res.rows[0];
  });

  if (finalStatus === 'failed') {
    return {
      ok: false,
      httpStatus: 400,
      error: input.source === 'soutenir'
        ? 'Paiement Mobile Money indisponible pour le moment.'
        : (apiResult.error || 'Échec initiation dépôt Kotani Pay'),
      payin: rowToView(updatedRow, input.source === 'soutenir'),
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    payin: rowToView(updatedRow, input.source === 'soutenir'),
  };
}

export async function createAndStartPayin(input: CreatePayinInput): Promise<CreatePayinResult> {
  const provider = input.provider ?? (await getActivePayinProvider().catch(() => 'maishapay' as const));
  if (provider === 'kotanipay') {
    return createAndStartKotaniPayPayin(input);
  }
  if (provider === 'cryptomus') {
    return createAndStartCryptomusPayin(input);
  }
  if (provider === 'pawapay') {
    return createAndStartPawaPayPayin(input);
  }
  return createAndStartMaishaPayPayin(input);
}

export async function createAndStartMaishaPayPayin(input: CreatePayinInput): Promise<CreatePayinResult> {
  const settings = await resolveMaishaPaySettings();
  if (!settings || !settings.publicApiKey || !settings.secretApiKey) {
    return { ok: false, httpStatus: 503, error: 'MaishaPay n’est pas encore configuré.' };
  }
  if (!settings.payinEnabled) {
    return { ok: false, httpStatus: 503, error: 'Les encaissements MaishaPay sont désactivés.' };
  }
  if (input.source === 'soutenir' && !settings.publicSupportPayinEnabled) {
    return { ok: false, httpStatus: 503, error: 'Le paiement Mobile Money direct sur Soutenir est désactivé.' };
  }

  if (input.currency !== 'USD' && input.currency !== 'CDF') {
    return { ok: false, httpStatus: 400, error: 'Devise non supportée (USD ou CDF uniquement).' };
  }

  const amountMinor = Math.round(Number(input.amountMinor));
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return { ok: false, httpStatus: 400, error: 'Montant invalide.' };
  }
  // Règles MaishaPay : >= 0.50 USD (on recommande >= 1 USD en public) et > 100 CDF.
  if (input.currency === 'USD' && amountMinor < 50) {
    return { ok: false, httpStatus: 400, error: 'Montant minimum MaishaPay : 0,50 USD.' };
  }
  if (input.currency === 'CDF' && amountMinor < 15000) {
    return { ok: false, httpStatus: 400, error: 'Montant minimum MaishaPay : 150 CDF.' };
  }

  let phoneE164 = '';
  let network: ReturnType<typeof maishapayNetworkForProvider> = null;
  if (input.channel === 'MOBILEMONEY') {
    network = maishapayNetworkForProvider(input.operator ?? '');
    if (!network) {
      return { ok: false, httpStatus: 400, error: 'Opérateur Mobile Money invalide (Airtel, M-Pesa, Orange ou Africell).' };
    }
    const normalizedPhone = normalizeDrcE164Msisdn(input.phone ?? '');
    if (!normalizedPhone) {
      return { ok: false, httpStatus: 400, error: 'Numéro Mobile Money congolais invalide (ex. +243990000000 ou 0990000000).' };
    }
    phoneE164 = normalizedPhone;
  } else {
    phoneE164 = cleanText(input.phone, 30, '+243000000000');
  }

  const id = randomUUID();
  const reference = `WAB-PAY-${id.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
  const gatewayMode = maishapayGatewayMode(settings.mode);
  const customerName = cleanText(input.customerName, 100, input.source === 'soutenir' ? 'Lecteur Wab-infos' : 'Administration RH');
  const customerEmail = cleanText(input.customerEmail, 150, 'soutien@wab-infos.com');
  const motif = cleanText(input.motif, 180, input.source === 'soutenir' ? 'Soutien média Wab-infos' : 'Encaissement Admin RH');
  const operatorSlug = input.channel === 'CARD' ? 'card' : (input.operator ?? '').trim().toLowerCase();

  await withRhClient(async (client) => {
    await client.query(
      `INSERT INTO redaction_rh.payin_transactions (
         id, reference, provider, gateway_mode, source, channel, operator,
         currency, amount_minor, phone, customer_name, customer_email, motif,
         status, created_by
       ) VALUES ($1, $2, 'maishapay', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pending', $13)`,
      [
        id,
        reference,
        gatewayMode,
        input.source,
        input.channel,
        operatorSlug,
        input.currency,
        amountMinor,
        phoneE164,
        customerName,
        customerEmail,
        motif,
        cleanText(input.actorEmail, 180, input.source === 'soutenir' ? 'reader' : 'admin'),
      ],
    );
  });

  const callbackUrl = `${maishapayCallbackBaseUrl()}/api/redaction/rh/payins/webhook/maishapay`;
  const creds = {
    mode: settings.mode,
    publicApiKey: settings.publicApiKey,
    secretApiKey: settings.secretApiKey,
  };

  const apiResult = input.channel === 'CARD'
    ? await initializeMaishaPayCardPayin(creds, {
        reference,
        amountMinor: BigInt(amountMinor),
        currency: input.currency,
        customerFullName: customerName,
        customerPhone: phoneE164,
        customerEmail,
        callbackUrl,
      })
    : await initializeMaishaPayMobileMoneyPayin(creds, {
        reference,
        amountMinor: BigInt(amountMinor),
        currency: input.currency,
        network: network!,
        phoneE164,
        customerFullName: customerName,
        customerEmail,
        callbackUrl,
      });

  const finalStatus: PayinStatus = apiResult.normalizedStatus;
  const updatedRow = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `UPDATE redaction_rh.payin_transactions
       SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
           payment_page_url = COALESCE($3::text, payment_page_url),
           status = $4::varchar,
           provider_status = $5::varchar,
           provider_error = $6::varchar,
           fee_minor = COALESCE($7::bigint, fee_minor),
           total_minor = COALESCE($8::bigint, total_minor),
           paid_at = CASE WHEN $4::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        apiResult.transactionId,
        apiResult.paymentPageUrl,
        finalStatus,
        apiResult.rawStatus,
        finalStatus === 'failed' ? apiResult.message.slice(0, 490) : null,
        apiResult.feeMinor !== null ? Number(apiResult.feeMinor) : null,
        apiResult.totalMinor !== null ? Number(apiResult.totalMinor) : null,
      ],
    );
    return res.rows[0];
  });

  if (finalStatus === 'failed') {
    return {
      ok: false,
      httpStatus: 400,
      error: input.source === 'soutenir'
        ? 'Le paiement Mobile Money a été refusé ou n’a pas pu démarrer. Vérifiez le numéro ou l’opérateur.'
        : (apiResult.message || 'Échec d’initiation MaishaPay'),
      payin: rowToView(updatedRow, input.source === 'soutenir'),
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    payin: rowToView(updatedRow, input.source === 'soutenir'),
  };
}

export async function syncMaishaPayPayinByReference(
  reference: string,
  maskSensitive = false,
): Promise<PayinTransactionView | null> {
  const row = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `SELECT * FROM redaction_rh.payin_transactions WHERE reference = $1 LIMIT 1`,
      [reference.trim()],
    );
    return res.rows[0] ?? null;
  });
  if (!row) return null;
  if (row.status !== 'pending') {
    return rowToView(row, maskSensitive);
  }

  if (row.provider === 'kotanipay') {
    const creds = await getKotaniPayCredentialsForMode(row.gateway_mode === 1 ? 'live' : 'sandbox');
    if (!creds) return rowToView(row, maskSensitive);

    const check = await checkKotaniPayDeposit(creds, row.provider_tx_id || row.reference);
    if (check.normalizedStatus === 'pending') {
      return rowToView(row, maskSensitive);
    }

    const nextStatus: PayinStatus = check.normalizedStatus;
    const updated = await withRhClient(async (client) => {
      const res = await client.query<PayinRow>(
        `UPDATE redaction_rh.payin_transactions
         SET status = $2::varchar,
             provider_status = $3::varchar,
             provider_error = $4::varchar,
             paid_at = CASE WHEN $2::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
             updated_at = now()
         WHERE id = $1 AND status = 'pending'
         RETURNING *`,
        [row.id, nextStatus, check.rawStatus, nextStatus === 'failed' ? (check.error || check.rawStatus).slice(0, 490) : null],
      );
      if (res.rows[0]) return res.rows[0];
      const current = await client.query<PayinRow>(
        `SELECT * FROM redaction_rh.payin_transactions WHERE id = $1`,
        [row.id],
      );
      return current.rows[0];
    });
    return rowToView(updated, maskSensitive);
  }

  if (row.provider === 'cryptomus') {
    const cm = await resolveCryptomusSettings();
    if (!cm?.merchantUuid || !cm?.paymentApiKey) return rowToView(row, maskSensitive);

    const check = await checkCryptomusPayment(
      { merchantUuid: cm.merchantUuid, paymentApiKey: cm.paymentApiKey },
      row.provider_tx_id ? { uuid: row.provider_tx_id } : { orderId: row.reference },
    );
    if (check.normalizedStatus === 'pending') {
      return rowToView(row, maskSensitive);
    }

    const nextStatus: PayinStatus = check.normalizedStatus;
    const updated = await withRhClient(async (client) => {
      const res = await client.query<PayinRow>(
        `UPDATE redaction_rh.payin_transactions
         SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
             status = $3::varchar,
             provider_status = $4::varchar,
             provider_error = $5::varchar,
             paid_at = CASE WHEN $3::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
             updated_at = now()
         WHERE id = $1 AND status = 'pending'
         RETURNING *`,
        [row.id, check.uuid, nextStatus, check.rawStatus, nextStatus === 'failed' ? check.message.slice(0, 490) : null],
      );
      if (res.rows[0]) return res.rows[0];
      const current = await client.query<PayinRow>(
        `SELECT * FROM redaction_rh.payin_transactions WHERE id = $1`,
        [row.id],
      );
      return current.rows[0];
    });
    return rowToView(updated, maskSensitive);
  }

  if (row.provider === 'pawapay') {
    const creds = await getPawaPayCredentialsForMode(row.gateway_mode === 1 ? 'live' : 'sandbox');
    if (!creds) return rowToView(row, maskSensitive);

    const check = await checkPawaPayDeposit(creds, row.provider_tx_id || row.id);
    if (check.normalizedStatus === 'pending') {
      return rowToView(row, maskSensitive);
    }

    const nextStatus: PayinStatus = check.normalizedStatus;
    const updated = await withRhClient(async (client) => {
      const res = await client.query<PayinRow>(
        `UPDATE redaction_rh.payin_transactions
         SET status = $2::varchar,
             provider_status = $3::varchar,
             provider_error = $4::varchar,
             paid_at = CASE WHEN $2::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
             updated_at = now()
         WHERE id = $1 AND status = 'pending'
         RETURNING *`,
        [row.id, nextStatus, check.rawStatus, nextStatus === 'failed' ? check.message.slice(0, 490) : null],
      );
      if (res.rows[0]) return res.rows[0];
      const current = await client.query<PayinRow>(
        `SELECT * FROM redaction_rh.payin_transactions WHERE id = $1`,
        [row.id],
      );
      return current.rows[0];
    });
    return rowToView(updated, maskSensitive);
  }

  const creds = await getMaishaPayCredentialsForMode(row.gateway_mode === 1 ? 'live' : 'sandbox');
  if (!creds) return rowToView(row, maskSensitive);

  const check = await checkMaishaPayTransaction(creds, {
    transactionId: row.provider_tx_id || row.reference,
    useRef: !row.provider_tx_id,
  });

  if (check.normalizedStatus === 'pending') {
    return rowToView(row, maskSensitive);
  }

  const nextStatus: PayinStatus = check.normalizedStatus;
  const updated = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `UPDATE redaction_rh.payin_transactions
       SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
           status = $3::varchar,
           provider_status = $4::varchar,
           provider_error = $5::varchar,
           fee_minor = COALESCE($6::bigint, fee_minor),
           total_minor = COALESCE($7::bigint, total_minor),
           paid_at = CASE WHEN $3::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE id = $1 AND status = 'pending'
       RETURNING *`,
      [
        row.id,
        check.transactionId,
        nextStatus,
        check.rawStatus,
        nextStatus === 'failed' ? check.message.slice(0, 490) : null,
        check.feeMinor !== null ? Number(check.feeMinor) : null,
        check.totalMinor !== null ? Number(check.totalMinor) : null,
      ],
    );
    if (res.rows[0]) return res.rows[0];
    const current = await client.query<PayinRow>(
      `SELECT * FROM redaction_rh.payin_transactions WHERE id = $1`,
      [row.id],
    );
    return current.rows[0];
  });

  return rowToView(updated, maskSensitive);
}

export async function processMaishaPayPayinWebhook(
  body: unknown,
): Promise<{ status: number; ok: boolean; handled: boolean }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 200, ok: true, handled: false };
  }
  const payload = body as Record<string, unknown>;
  const rawTxId = payload.transactionId ? String(payload.transactionId).trim() : '';
  const rawRef = payload.originatingTransactionId
    ? String(payload.originatingTransactionId).trim()
    : payload.transactionReference
      ? String(payload.transactionReference).trim()
      : '';

  if (!rawTxId && !rawRef) {
    return { status: 200, ok: true, handled: false };
  }

  const row = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `SELECT * FROM redaction_rh.payin_transactions
       WHERE ($1 <> '' AND provider_tx_id = $1)
          OR ($2 <> '' AND reference = $2)
       LIMIT 1`,
      [rawTxId, rawRef],
    );
    return res.rows[0] ?? null;
  });

  if (!row) {
    return { status: 200, ok: true, handled: false };
  }

  // Toujours vérifier côté serveur MaishaPay (/v2/check) — les webhooks MaishaPay n’ont pas de signature HMAC.
  const creds = await getMaishaPayCredentialsForMode(row.gateway_mode === 1 ? 'live' : 'sandbox');
  if (!creds) {
    return { status: 503, ok: false, handled: false };
  }

  const verifyId = rawTxId || row.provider_tx_id || row.reference;
  const check = await checkMaishaPayTransaction(creds, {
    transactionId: verifyId,
    useRef: !rawTxId && !row.provider_tx_id,
  });

  if (check.normalizedStatus === 'pending') {
    return { status: 200, ok: true, handled: false };
  }

  await withRhClient(async (client) => {
    await client.query(
      `UPDATE redaction_rh.payin_transactions
       SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
           status = $3::varchar,
           provider_status = $4::varchar,
           provider_error = $5::varchar,
           fee_minor = COALESCE($6::bigint, fee_minor),
           total_minor = COALESCE($7::bigint, total_minor),
           paid_at = CASE WHEN $3::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE id = $1 AND status = 'pending'`,
      [
        row.id,
        check.transactionId || rawTxId || null,
        check.normalizedStatus,
        check.rawStatus,
        check.normalizedStatus === 'failed' ? check.message.slice(0, 490) : null,
        check.feeMinor !== null ? Number(check.feeMinor) : null,
        check.totalMinor !== null ? Number(check.totalMinor) : null,
      ],
    );
  });

  return { status: 200, ok: true, handled: true };
}

export async function processPawaPayPayinWebhook(
  body: unknown,
): Promise<{ status: number; ok: boolean; handled: boolean }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 200, ok: true, handled: false };
  }
  const payload = body as Record<string, unknown>;
  const depositId = payload.depositId ? String(payload.depositId).trim() : '';
  if (!depositId) return { status: 200, ok: true, handled: false };

  const row = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `SELECT * FROM redaction_rh.payin_transactions
       WHERE provider = 'pawapay' AND (provider_tx_id = $1::varchar OR id::text = $1::text)
       LIMIT 1`,
      [depositId],
    );
    return res.rows[0] ?? null;
  });

  if (!row) return { status: 200, ok: true, handled: false };
  if (row.status !== 'pending') return { status: 200, ok: true, handled: true };

  const creds = await getPawaPayCredentialsForMode(row.gateway_mode === 1 ? 'live' : 'sandbox');
  if (!creds) return { status: 503, ok: false, handled: false };

  // Toujours vérifier serveur-à-serveur auprès de GET /v2/deposits/{depositId}
  const check = await checkPawaPayDeposit(creds, depositId);
  if (check.normalizedStatus === 'pending') {
    return { status: 200, ok: true, handled: false };
  }

  await withRhClient(async (client) => {
    await client.query(
      `UPDATE redaction_rh.payin_transactions
       SET status = $2::varchar,
           provider_status = $3::varchar,
           provider_error = $4::varchar,
           paid_at = CASE WHEN $2::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE id = $1 AND status = 'pending'`,
      [
        row.id,
        check.normalizedStatus,
        check.rawStatus,
        check.normalizedStatus === 'failed' ? check.message.slice(0, 490) : null,
      ],
    );
  });

  return { status: 200, ok: true, handled: true };
}

export async function processCryptomusPayinWebhook(
  body: unknown,
): Promise<{ status: number; ok: boolean; handled: boolean }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { status: 400, ok: false, handled: false };
  }
  const payload = body as Record<string, unknown>;
  const cm = await resolveCryptomusSettings();
  if (!cm || !cm.paymentApiKey) {
    return { status: 503, ok: false, handled: false };
  }

  if (!verifyCryptomusWebhookSignature(payload, cm.paymentApiKey)) {
    return { status: 403, ok: false, handled: false };
  }

  const orderId = payload.order_id ? String(payload.order_id).trim() : '';
  const uuid = payload.uuid ? String(payload.uuid).trim() : '';
  if (!orderId && !uuid) {
    return { status: 200, ok: true, handled: false };
  }

  const row = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `SELECT * FROM redaction_rh.payin_transactions
       WHERE provider = 'cryptomus'
         AND (($1 <> '' AND provider_tx_id = $1) OR ($2 <> '' AND reference = $2))
       LIMIT 1`,
      [uuid, orderId],
    );
    return res.rows[0] ?? null;
  });

  if (!row) return { status: 200, ok: true, handled: false };
  if (row.status !== 'pending') return { status: 200, ok: true, handled: true };

  const check = await checkCryptomusPayment(
    { merchantUuid: cm.merchantUuid, paymentApiKey: cm.paymentApiKey },
    uuid ? { uuid } : { orderId: row.reference },
  );
  if (check.normalizedStatus === 'pending') {
    return { status: 200, ok: true, handled: false };
  }

  await withRhClient(async (client) => {
    await client.query(
      `UPDATE redaction_rh.payin_transactions
       SET provider_tx_id = COALESCE($2::varchar, provider_tx_id),
           status = $3::varchar,
           provider_status = $4::varchar,
           provider_error = $5::varchar,
           paid_at = CASE WHEN $3::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE id = $1 AND status = 'pending'`,
      [
        row.id,
        check.uuid || uuid || null,
        check.normalizedStatus,
        check.rawStatus,
        check.normalizedStatus === 'failed' ? check.message.slice(0, 490) : null,
      ],
    );
  });

  return { status: 200, ok: true, handled: true };
}

export async function processKotaniPayPayinWebhook(
  rawBody: string,
  signatureHeader: string | null | undefined,
): Promise<{ status: number; ok: boolean; handled: boolean }> {
  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { status: 400, ok: false, handled: false };
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return { status: 400, ok: false, handled: false };
  }

  const kpSettings = await resolveKotaniPaySettings();
  if (kpSettings?.webhookSecret && !verifyKotaniPayWebhookSignature(rawBody, signatureHeader, kpSettings.webhookSecret)) {
    return { status: 403, ok: false, handled: false };
  }

  const data = (payload.data && typeof payload.data === 'object' ? payload.data : payload) as Record<string, unknown>;
  const referenceId = String(
    data.referenceId ?? data.reference_id ?? payload.referenceId ?? payload.reference_id ?? '',
  ).trim();
  if (!referenceId) {
    return { status: 200, ok: true, handled: false };
  }

  const row = await withRhClient(async (client) => {
    const res = await client.query<PayinRow>(
      `SELECT * FROM redaction_rh.payin_transactions
       WHERE provider = 'kotanipay'
         AND (reference = $1 OR provider_tx_id = $1)
       LIMIT 1`,
      [referenceId],
    );
    return res.rows[0] ?? null;
  });

  if (!row) return { status: 200, ok: true, handled: false };
  if (row.status !== 'pending') return { status: 200, ok: true, handled: true };

  const rawStatus = String(data.status ?? data.transactionStatus ?? payload.status ?? 'PENDING');
  let outcome = mapKotaniPayStatus(rawStatus);
  let finalRawStatus = rawStatus;
  let finalError: string | undefined;

  const creds = await getKotaniPayCredentialsForMode(row.gateway_mode === 1 ? 'live' : 'sandbox');
  if (creds) {
    const check = await checkKotaniPayDeposit(creds, row.reference);
    if (check.ok) {
      outcome = check.normalizedStatus;
      finalRawStatus = check.rawStatus;
      finalError = check.error;
    }
  }

  if (outcome === 'pending') {
    return { status: 200, ok: true, handled: false };
  }

  await withRhClient(async (client) => {
    await client.query(
      `UPDATE redaction_rh.payin_transactions
       SET status = $2::varchar,
           provider_status = $3::varchar,
           provider_error = $4::varchar,
           paid_at = CASE WHEN $2::varchar = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE id = $1 AND status = 'pending'`,
      [
        row.id,
        outcome,
        finalRawStatus,
        outcome === 'failed' ? (finalError || finalRawStatus).slice(0, 490) : null,
      ],
    );
  });

  return { status: 200, ok: true, handled: true };
}

export async function listAdminPayinTransactions(limit = 25): Promise<PayinTransactionView[]> {
  return withRhClient(async (client) => {
    try {
      const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 100);
      const res = await client.query<PayinRow>(
        `SELECT * FROM redaction_rh.payin_transactions
         ORDER BY created_at DESC
         LIMIT $1`,
        [safeLimit],
      );
      return res.rows.map((row) => rowToView(row, false));
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === '42P01') return [];
      throw err;
    }
  });
}
