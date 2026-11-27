"""Create a completely isolated Zotero profile and an ASCII two-page PDF fixture."""
import json
import argparse
import wave
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--runner', choices=['smoke', 'restart'], default='smoke')
parser.add_argument('--edition', choices=['public', 'full'], default='full')
parser.add_argument('--base', type=Path, default=ROOT / 'work' / 'native-smoke')
args = parser.parse_args()
base = args.base.resolve()
profile = base / 'profile'
data = base / 'data'
extensions = profile / 'extensions'
extensions.mkdir(parents=True, exist_ok=True)
data.mkdir(parents=True, exist_ok=True)
preferences = {
    'intl.locale.requested': 'zh-CN',
    'extensions.zotero.dataDir': str(data), 'extensions.zotero.useDataDir': True,
    'extensions.zotero.firstRun': False, 'extensions.zotero.firstRun2': False,
    'extensions.zoteroWinWordIntegration.skipInstallation': True,
    'extensions.zoteroOpenOfficeIntegration.skipInstallation': True,
    'extensions.zotero.httpServer.enabled': False,
    'extensions.autoDisableScopes': 0, 'extensions.enabledScopes': 15,
    'extensions.startupScanScopes': 15, 'browser.shell.checkDefaultBrowser': False,
    'toolkit.telemetry.reportingpolicy.firstRun': False,
    'datareporting.policy.dataSubmissionEnabled': False,
    'extensions.logging.enabled': True,
    'devtools.debugger.remote-enabled': True, 'devtools.chrome.enabled': True,
    'devtools.debugger.prompt-connection': False,
}
(profile / 'user.js').write_text('\n'.join('user_pref(' + json.dumps(k) + ', ' + json.dumps(v) + ');' for k, v in preferences.items()), encoding='utf-8')
version = json.loads((ROOT / 'src/manifest.json').read_text(encoding='utf-8'))['version']
name = f'yuewei-public-{version}.xpi' if args.edition == 'public' else f'yuewei-{version}.xpi'
(extensions / 'yuewei@paper.local.xpi').write_bytes((ROOT / 'dist' / name).read_bytes())
with ZipFile(extensions / 'yuewei-smoke@test.local.xpi', 'w', ZIP_DEFLATED) as archive:
    archive.writestr('manifest.json', json.dumps({'manifest_version': 2, 'name': 'Yuewei isolated test runner', 'version': '0.0.1', 'applications': {'zotero': {'id': 'yuewei-smoke@test.local', 'update_url': 'https://yuewei.invalid/updates.json', 'strict_min_version': '10.0', 'strict_max_version': '10.*'}}}))
    script = (ROOT / 'tests' / f'native-{args.runner}-bootstrap.js').read_text(encoding='utf-8')
    archive.writestr('bootstrap.js', script.replace('YUEWEI_FIXTURE_BASE', json.dumps(str(base))))
objects = []
objects.append(b'<< /Type /Catalog /Pages 2 0 R >>')
objects.append(b'<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>')
for page, text in [(1, 'Synthetic medical image segmentation paper. FULLTEXT_MARKER. Input: images. Output: pixel labels. Method and experiments are synthetic.'), (2, 'Second page. Limitations: no real scientific claims. END_OF_SYNTHETIC_FULL_PAPER')]:
    stream = ('BT /F1 12 Tf 50 760 Td (' + text + ') Tj ET').encode('ascii')
    content_id = 4 if page == 1 else 6
    objects.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents {content_id} 0 R >>'.encode())
    objects.append(b'<< /Length ' + str(len(stream)).encode() + b' >>\nstream\n' + stream + b'\nendstream')
objects.append(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
pdf = b'%PDF-1.4\n'
offsets = [0]
for index, obj in enumerate(objects, 1):
    offsets.append(len(pdf)); pdf += str(index).encode() + b' 0 obj\n' + obj + b'\nendobj\n'
xref = len(pdf)
pdf += b'xref\n0 8\n0000000000 65535 f \n' + b''.join(f'{offset:010d} 00000 n \n'.encode() for offset in offsets[1:])
pdf += f'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
(base / 'fixture.pdf').write_bytes(pdf)
# Use the same physical page order as the source and put the translated text
# on opposite sides to verify that navigation does not assume Chinese is right.
import pymupdf
with pymupdf.open() as comparison:
    for index, original in enumerate([
        'Synthetic medical image segmentation paper. FULLTEXT_MARKER. Input: images. Output: pixel labels. Method and experiments are synthetic.',
        'Second page. Limitations: no real scientific claims. END_OF_SYNTHETIC_FULL_PAPER',
    ]):
        page = comparison.new_page(width=1224, height=792)
        english_x, chinese_x = (48, 660) if index == 0 else (660, 48)
        page.insert_text((english_x, 32), original[:78], fontsize=11)
        page.insert_text((english_x, 51), original[78:], fontsize=11)
        page.insert_text((chinese_x, 100), '这里是中文对照段落，用于验证临床图像论文的原文定位。', fontname='china-s', fontsize=14)
        page.insert_text((chinese_x, 127), '中文文本可以按物理页码定位和高亮。', fontname='china-s', fontsize=14)
    comparison.save(base / 'fixture.compare.pdf')
with wave.open(str(base / 'dictation-fixture.wav'), 'wb') as recording:
    recording.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
    recording.writeframes(b'\x00\x00' * 8000)
(base / '阅读模板.md').write_text('\ufeff---\ntype: paper\ntitle: "{{title}}"\n---\n\n# 医学图像论文笔记\n\n## 核心理解\n    保留模板缩进\n\n## TEMPLATE_IMPORT_MARKER\n', encoding='utf-8')
print(json.dumps({'profile': str(profile), 'data': str(data)}, ensure_ascii=False))
