import { imageFileName } from '@/components/print/sheetImage'

describe('JPG file name', () => {
  it('keeps letters of any language, digits, spaces and . _ -', () => {
    expect(imageFileName('Stammbaum Müller & Söhne', '40×50 cm')).toBe('Stammbaum Müller Söhne 40x50 cm.jpg')
    expect(imageFileName('„Linie“ von Anna/Peter', 'A3')).toBe('Linie von Anna Peter A3.jpg')
  })
  it('falls back to a plain name', () => {
    expect(imageFileName('  ', 'A4')).toBe('Stammbaum A4.jpg')
  })
})
