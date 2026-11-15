import { describe, expect, it } from 'vitest';
import { bulkTemplateCsv, MAX_BULK_ROWS, parseBulkBooking, parseCsv } from './bulk-booking';

const stations = [
  { id: '00000000-0000-4000-8000-000000000001', code: 'RJT', name: 'Rajkot', city: 'Rajkot' },
  { id: '00000000-0000-4000-8000-000000000002', code: 'HWH', name: 'Howrah', city: 'Kolkata' },
];

describe('parseCsv', () => {
  it('reads quoted cells, doubled quotes, CRLF and a BOM, and skips blank lines', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\n\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
    ]);
  });
});

describe('parseBulkBooking', () => {
  it('reads the template as a valid booking', () => {
    const { fileError, rows } = parseBulkBooking(bulkTemplateCsv(), stations);
    expect(fileError).toBeNull();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.errors).toEqual([]);
    expect(rows[0]?.input).toMatchObject({
      originStationId: stations[0]?.id,
      destinationStationId: stations[1]?.id,
      packages: 6,
      weightGrams: 80_000,
      declaredValuePaise: 2_500_000,
      pickup: false,
      receiverName: 'Kolkata Hardware',
      acceptTerms: true,
    });
  });

  it('says what is wrong with each row, with its line in the file', () => {
    const csv = [
      'From,To,Packages,Weight KG,Goods,Receiver,Pickup,Pickup_Address,Pickup_Pincode',
      'rjt,XYZ,2,10,Cloth,Shah',
      'RJT,HWH,2,ten,Cloth,Shah',
      'RJT,HWH,0,10,Cloth,Shah,yes,,',
      'RJT,HWH,1,"1,5",Cloth,Shah',
    ].join('\n');
    const { rows } = parseBulkBooking(csv, stations);
    expect(rows.map((r) => r.line)).toEqual([2, 3, 4, 5]);
    expect(rows[0]?.errors).toEqual(['To station "XYZ" is not one we serve']);
    expect(rows[1]?.errors).toEqual(['Weight should be a number of kg, like 80 or 12.5']);
    expect(rows[2]?.errors).toEqual(
      expect.arrayContaining(['At least 1 package', 'Where to pick up from?']),
    );
    expect(rows[3]?.errors.length).toBeGreaterThan(0);
  });

  it('refuses files without the needed columns, or too many rows', () => {
    expect(parseBulkBooking('from,to\nRJT,HWH', stations).fileError).toMatch(/packages/);
    expect(parseBulkBooking('from,to,packages', stations).fileError).toMatch(/no bookings/);
    const many = [bulkTemplateCsv().split('\r\n')[0]]
      .concat(Array(MAX_BULK_ROWS + 1).fill('RJT,HWH,1,1,Cloth,Shah'))
      .join('\n');
    expect(parseBulkBooking(many, stations).fileError).toMatch(/Up to 100/);
  });
});
