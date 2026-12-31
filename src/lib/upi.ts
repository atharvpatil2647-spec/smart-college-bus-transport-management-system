export const PHONEPE_UPI_ID = '9860328309@ybl';
export const PHONEPE_PAYEE_NAME = 'College Bus Transport';
export const PHONEPE_QR_IMAGE = '/assets/aistudio/image_bdfbdc59.png';

export function buildPhonePeUpiLink(amount: number | null | undefined, note: string): string {
  const params = new URLSearchParams({
    pa: PHONEPE_UPI_ID,
    pn: PHONEPE_PAYEE_NAME,
    cu: 'INR',
    tn: note,
  });
  if (typeof amount === 'number' && amount > 0) {
    params.set('am', String(amount));
  }
  return `upi://pay?${params.toString()}`;
}
