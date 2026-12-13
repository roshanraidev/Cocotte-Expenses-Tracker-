"""Reproduce the fixed November reference import. Requires PyMuPDF.

The text is mapped by position to the PDF's actual grid lines. Independently
sample the raster of each cell for orange highlighting and check the matching
vector fill. Empty cells retain an empty value.
"""
import json
import sys
from pathlib import Path

import pymupdf as pdf

document = pdf.open(sys.argv[1])
assert len(document) == 2
categories = []
groups = ["L'Apero", 'Mains', 'Burgers', 'Salads', 'Sides', 'Sauces', 'Brunch', 'Dessert']
columns = ['Peanuts', 'Gluten', 'Nuts', 'Mollusc', 'Sesame', 'Crustaceans', 'Fish', 'Eggs',
           'Soy', 'Milk', 'Celery', 'Mustard', 'Sulphite', 'Lupin']
orange_count = dish_count = 0
category = None
for index, page in enumerate(document):
    drawings = page.get_drawings()
    black = [row['rect'] for row in drawings if row['fill'] == (0, 0, 0)]
    xs = sorted({round((r.x0 + r.x1) / 2, 2) for r in black if r.width < 1 and r.height > 13})
    ys = sorted({round((r.y0 + r.y1) / 2, 2) for r in black if r.height < .5 and r.width > 200})
    assert len(xs) == 16
    if index == 0:
        expected_xs = xs
    assert xs == expected_xs
    raster = page.get_pixmap(matrix=pdf.Matrix(2, 2), colorspace=pdf.csRGB, alpha=False)
    orange = [d['rect'] for d in drawings if d['fill'] and 0.90 < d['fill'][0] < .96
              and .46 < d['fill'][1] < .52 and .16 < d['fill'][2] < .23]
    spans = [s for b in page.get_text('dict')['blocks'] if 'lines' in b
             for l in b['lines'] for s in l['spans'] if s['text'].strip()]
    for top, bottom in zip(ys, ys[1:]):
        if index == 0 and top < 124 or index == 1 and top >= 480:
            continue
        texts = [[] for _ in range(15)]
        for span in spans:
            x0, _, x1, _ = span['bbox']
            x, baseline = (x0 + x1) / 2, span['origin'][1]
            if top < baseline < bottom:
                for col, (left, right) in enumerate(zip(xs, xs[1:])):
                    if left < x < right:
                        texts[col].append((x, span['text']))
                        break
        name, *values = [''.join(s for _, s in sorted(items)).strip() for items in texts]
        assert name, (index, top)
        if name in groups:
            assert values == columns, (name, values)
            category = {'id': f'category-{len(categories)+1}', 'name': name, 'dishes': []}
            categories.append(category)
            continue
        assert category
        cells = []
        for value, (left, right) in zip(values, zip(xs[1:], xs[2:])):
            centre = pdf.Point((left + right) / 2, (top + bottom) / 2)
            painted = any(centre in rect for rect in orange)
            pixel = raster.pixel(round((left + 1.3)*2), round((top + 1.3)*2))
            sampled = pixel[0] > 210 and 105 < pixel[1] < 150 and pixel[2] < 75
            assert painted == sampled, (index, top, left, pixel)
            ink = sum(1 for py in range(round((top+1.3)*2), round((bottom-1.3)*2))
                      for px in range(round((left+1.3)*2), round((right-1.3)*2))
                      if max(raster.pixel(px, py)) < 95)
            assert (ink > 3) == bool(value), (index, top, left, value, ink)
            orange_count += int(painted)
            cells.append({'value': value, 'removable': painted, 'uncertain': False})
        underlined = any(r.x0 < 43 and r.y0 > top and r.y1 < bottom and 25 < r.width < 143 for r in black)
        # Fully blank source rows are readable, but require explicit review of the
        # missing information without filling in any of their cells.
        if all(not cell['value'] for cell in cells):
            for cell in cells:
                cell['uncertain'] = True
        dish_count += 1
        category['dishes'].append({'id': f'dish-{dish_count}', 'name': name, 'archived': False,
                                   'underlined': underlined, 'cells': cells})
assert [x['name'] for x in categories] == groups
assert dish_count == 64, dish_count
assert orange_count == 5, orange_count
Path('src/lib/allergen-chart/november-reference.json').write_text(
    json.dumps({'chartDate': '', 'categories': categories}, ensure_ascii=False, separators=(',', ':'))+'\n')
page = document[0]
logo = pdf.Rect(276.52, 53.99, 552.16, 103.52)
page.get_pixmap(matrix=pdf.Matrix(3, 3), clip=logo, alpha=False).save('public/allergen-chart/cocotte-original.png')
for xref, filename in [(7, 'calibri-bold-italic'), (10, 'calibri-bold'), (12, 'arial-bold'), (14, 'arial-regular')]:
    name, extension, _, data = document.extract_font(xref)
    assert extension == 'ttf' and data
    Path(f'public/allergen-chart/{filename}.ttf').write_bytes(data)
print(f'{dish_count} dishes, {dish_count*14} cells, {orange_count} orange cells')
