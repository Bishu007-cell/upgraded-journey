# PDF Unicode Fonts

Place Unicode-capable TTF fonts here for PDF export rendering (Amharic and other non-Latin scripts).

Recommended filenames:
- `NotoSansEthiopic-Regular.ttf`
- `NotoSansEthiopic-Bold.ttf`

Alternative supported filenames:
- `NotoSans-Regular.ttf`
- `NotoSans-Bold.ttf`
- `DejaVuSans.ttf`
- `DejaVuSans-Bold.ttf`

You can also set explicit env vars:
- `PDF_FONT_PATH`
- `PDF_FONT_BOLD_PATH`

If non-Latin text exists and no Unicode font is found, PDF export will return an error instead of generating gibberish text.
