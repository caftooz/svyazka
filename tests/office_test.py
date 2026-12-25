"""Generate real examples and check files with independent Office parsers."""
from pathlib import Path
import sys
import openpyxl, docx, pptx, xlsxwriter
from pptx.util import Inches
folder = Path(sys.argv[1])
folder.mkdir(exist_ok=True, parents=True)
if len(sys.argv)==2:
    word=docx.Document()
    paragraph=word.add_paragraph()
    paragraph.add_run("Первый").bold=True
    paragraph.add_run(" остаток")
    word.save(folder/"test.docx")
    slides=pptx.Presentation()
    slide=slides.slides.add_slide(slides.slide_layouts[6])
    slide.shapes.add_textbox(Inches(1), Inches(1), Inches(4), Inches(2)).text="Текст"
    slides.save(folder/"test.pptx")
    with xlsxwriter.Workbook(folder/"test.xlsx") as xls:
        sheet=xls.add_worksheet()
        sheet.write("A1","Клуб")
        sheet.write("A2",15)
        sheet.write("B2","Клуб")
        sheet.write_formula("A3","=A2+1")
else:
    expected="Новый & <текст>"
    p=docx.Document(folder/"edited.docx").paragraphs[0]
    assert p.text==expected+" остаток" and p.runs[0].bold
    assert pptx.Presentation(folder/"edited.pptx").slides[0].shapes[0].text==expected
    s=openpyxl.load_workbook(folder/"edited.xlsx").active
    assert [s[a].value for a in ["A1","A2","B2","A3"]]==[expected,41,"Клуб","=A2+1"]
    print("PASS independent re-open incl. styles, formula, shared strings")
