import { Printer, X } from 'lucide-react';
import { formatDateTime } from '../types.ts';

interface ReceiptModalProps {
  receipt: {
    receiptNo: string;
    studentName: string;
    studentId: string;
    routeName: string;
    stopName?: string;
    feeType: string;
    amount: number;
    paymentMethod: string;
    utrRef?: string | null;
    status?: string;
    paidAt: string;
  } | null;
  onClose: () => void;
}

export default function ReceiptModal({ receipt, onClose }: ReceiptModalProps) {
  if (!receipt) return null;

  const isPending = receipt.status === 'pending';
  const isRejected = receipt.status === 'rejected';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 no-print">
          <h3 className="text-base font-semibold text-slate-900">Transport Fee Receipt</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            aria-label="Close receipt"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="border-b border-slate-200 pb-4 text-center">
            <p className="text-xs font-medium text-blue-700">Engineering College Transport Department</p>
            <h4 className="mt-1 text-lg font-bold text-slate-900">
              {isPending ? 'Payment Submission Slip' : isRejected ? 'Payment Rejected Notice' : 'Official Payment Receipt'}
            </h4>
            <p className="mt-1 font-mono text-xs text-slate-500">{receipt.receiptNo}</p>
          </div>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Student Name</dt>
              <dd className="font-medium text-slate-900 text-right">{receipt.studentName}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Student ID</dt>
              <dd className="font-mono text-slate-900">{receipt.studentId}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Route</dt>
              <dd className="text-slate-900 text-right">{receipt.routeName}</dd>
            </div>
            {receipt.stopName && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Boarding Stop</dt>
                <dd className="text-slate-900 text-right">{receipt.stopName}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Fee Plan</dt>
              <dd className="capitalize text-slate-900">
                {receipt.feeType === 'semester' ? 'One Semester (50% Compulsory)' : receipt.feeType}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Payment Method</dt>
              <dd className="text-right text-slate-900">{receipt.paymentMethod}</dd>
            </div>
            {receipt.utrRef && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">UTR / Ref No</dt>
                <dd className="font-mono text-xs font-semibold text-slate-900">{receipt.utrRef}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Date & Time</dt>
              <dd className="tabular-nums text-slate-900">{formatDateTime(receipt.paidAt)}</dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-slate-200 pt-3 text-base font-bold">
              <dt className="text-slate-900">{isPending ? 'Amount Submitted' : 'Amount Paid'}</dt>
              <dd className="font-mono tabular-nums text-blue-700">₹{receipt.amount.toLocaleString('en-IN')}</dd>
            </div>
          </dl>

          <p className={`mt-5 text-center text-xs ${isPending ? 'text-amber-700' : isRejected ? 'text-red-700' : 'text-slate-500'}`}>
            {isPending
              ? 'Status: Pending Admin Verification · Official receipt activates after PhonePe confirmation'
              : isRejected
                ? 'Status: Rejected · Please verify your UTR or contact the College Transport Office'
                : 'Status: Paid · Verified by Smart College Bus Transport Management System'}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3 no-print">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-800"
          >
            <Printer className="h-4 w-4" />
            Print / Download PDF
          </button>
        </div>
      </div>
    </div>
  );
}
