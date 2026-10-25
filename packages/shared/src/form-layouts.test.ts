import { describe, expect, it } from 'vitest';
import {
  BILTY_FORM_SECTIONS,
  biltyFormIssues,
  formLayoutsSchema,
  resolveBiltyFormLayout,
} from './form-layouts';

const input = {
  vehicleNumber: undefined,
  consignor: { name: 'Sender', gstin: undefined, mobile: '9800000001', address: undefined },
  consignee: { name: 'Receiver', gstin: undefined, mobile: undefined, address: undefined },
  deliveryAddress: undefined,
  packing: undefined,
  contents: undefined,
  invoiceNumber: undefined,
  invoiceDate: undefined,
  declaredValuePaise: undefined,
  ewayBillNumber: undefined,
  remarks: undefined,
  goods: [],
} as unknown as Parameters<typeof biltyFormIssues>[1];

describe('bilty form layouts', () => {
  it('shows the standard form when nothing is set', () => {
    const l = resolveBiltyFormLayout(null);
    expect(l.sections.map((s) => s.key)).toEqual(BILTY_FORM_SECTIONS.map((s) => s.key));
    expect(l.fields.invoiceNumber).toEqual({
      label: 'Invoice no.',
      hidden: false,
      required: false,
    });
    expect(biltyFormIssues(l, input)).toEqual([]);
  });

  it('orders and renames sections, and hides, renames or requires fields', () => {
    const l = resolveBiltyFormLayout({
      sections: [{ key: 'documents', label: 'Papers' }, { key: 'route' }],
      fields: [
        { key: 'invoiceNumber', label: 'Customer bill no.', required: true },
        { key: 'remarks', hidden: true },
      ],
      defaults: { paymentType: 'PAID' },
    });
    expect(l.sections.slice(0, 2)).toEqual([
      { key: 'documents', label: 'Papers' },
      { key: 'route', label: 'Route' },
    ]);
    expect(l.sections).toHaveLength(BILTY_FORM_SECTIONS.length);
    expect(l.fields.remarks.hidden).toBe(true);
    expect(l.defaults.paymentType).toBe('PAID');
    expect(biltyFormIssues(l, input)).toEqual([
      { path: 'invoiceNumber', message: 'Enter Customer bill no.' },
    ]);
    expect(biltyFormIssues(l, { ...input, invoiceNumber: 'INV-1' })).toEqual([]);
  });

  it('counts goods lines for packing and contents', () => {
    const l = resolveBiltyFormLayout({ fields: [{ key: 'contents', required: true }] });
    expect(biltyFormIssues(l, input)).toHaveLength(1);
    expect(
      biltyFormIssues(l, { ...input, goods: [{ description: 'Hardware' }] } as typeof input),
    ).toEqual([]);
  });

  it('refuses layouts that make no sense', () => {
    const bad = (fields: unknown[]) => formLayoutsSchema.safeParse({ bilty: { fields } }).success;
    expect(bad([{ key: 'remarks', hidden: true, required: true }])).toBe(false);
    expect(bad([{ key: 'advance', required: true }])).toBe(false);
    expect(bad([{ key: 'packages', hidden: true }])).toBe(false);
    expect(bad([{ key: 'advance', hidden: true }])).toBe(true);
  });
});
