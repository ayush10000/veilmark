from pathlib import Path
root=Path(__file__).resolve().parent
p=root/'public'
s=(p/'index.html').read_text(encoding='utf8').replace('<link rel="stylesheet" href="app.css">','<style>'+(p/'app.css').read_text(encoding='utf8')+'</style>')
for n in ['veilmark.js','app.js']:
 s=s.replace('<script defer src="'+n+'"></script>','').replace('</body>','<script>'+ (p/n).read_text(encoding='utf8')+'</script></body>')
s=s.replace('href="veilmark.js" download','href="public/veilmark.js" download')
(root/'Open-Veilmark.html').write_text(s,encoding='utf8')
