#!/usr/bin/env python3
"""Surgically integrate the GUVI modules into the existing FRAUD-X React app.
Run from the repository root. Existing scene, GLBs, and unrelated source remain intact.
"""
from pathlib import Path
import re, shutil, sys

root = Path(__file__).resolve().parents[1]
src = root / 'frontend' / 'src'
app = src / 'App.jsx'
main = src / 'main.jsx'
required = ['GuviCommandModules.jsx','GuviCommand.css','GuviSession.jsx','GuviRoute.jsx']
if not app.is_file() or not main.is_file() or any(not (src/f).is_file() for f in required):
    sys.exit('Missing frontend source or update files. Extract the ZIP into the repository root first.')
original = app.read_text(encoding='utf-8-sig')
entry = main.read_text(encoding='utf-8-sig')
# Confirm the actual FRAUD-X command centre, never modify an unrelated app.
if 'function App(' not in original or 'workspace-panel' not in original or 'ModuleContent' not in original and 'GuviCommandModules' not in original:
    sys.exit('App.jsx does not match the expected FRAUD-X command centre. No files changed. Send its content for a tailored patch.')
if '<GuviCommandModules' not in original:
    target = re.compile(r'<ModuleContent\b(?:(?!/>)[\s\S])*?/>')
    matches = list(target.finditer(original))
    if len(matches) != 1 or 'module={selectedModule}' not in matches[0].group(0).replace(' ', ''):
        sys.exit('Could not identify the existing module render call safely. No files changed.')
    updated = target.sub(lambda m:m.group(0).replace('<ModuleContent','<GuviCommandModules',1),original,count=1)
    updated = 'import GuviCommandModules from "./GuviCommandModules.jsx";\n' + updated
else:
    updated = original
# Accurate operation summaries without changing module IDs, palettes or scene selection.
replacements = {
  'Explore a simulated transaction stream with live status filters and event details.':'Monitor saved transactions with automatic refresh and recorded risk results.',
  'Filter, sort, select and export a rich transaction dataset.':'Search, filter and export authenticated database records.',
  'Work through flagged cases, record analyst notes and capture decisions.':'Review stored alerts and submit labeled fraud feedback.',
  'Explore relationships between accounts, devices, IP addresses and merchants.':'Explore recipient activity derived from saved transaction records.',
  'Adjust a decision threshold and see its effect on evaluation metrics.':'Inspect the k-NN baseline and retrain from labeled feedback.',
  'Explore reporting snapshots and export a concise analytical report.':'View real detection counts and export database records.',
  'Personalize interface behavior, motion and notification preferences.':'Configure persistent detection thresholds and local display preferences.',
}
for old,new in replacements.items(): updated=updated.replace(old,new)
if 'GuviRoute.jsx' not in entry:
    new_entry,count=re.subn(r'(import\s+App\s+from\s+[\'\"])\./App\.jsx([\'\"])',r'\1./GuviRoute.jsx\2',entry)
    if count!=1: sys.exit('Cannot identify the App import in main.jsx. No files changed.')
else: new_entry=entry
backup=root/'.guvi-integration-backup';backup.mkdir(exist_ok=True)
for path, before, after in [(app,original,updated),(main,entry,new_entry)]:
    if before!=after:
        b=backup/path.name
        if not b.exists(): shutil.copy2(path,b)
        path.write_text(after,encoding='utf-8')
        print('Updated',path.relative_to(root))
    else: print('Already configured',path.relative_to(root))
# Fix the already diagnosed H2 driver fallback without touching schema or credentials.
properties = root / 'backend' / 'src' / 'main' / 'resources' / 'application.properties'
if properties.is_file():
    config = properties.read_text(encoding='utf-8')
    if 'spring.datasource.driver-class-name=' in config:
        fixed = re.sub(r'(?m)^spring\.datasource\.driver-class-name=.*$', 'spring.datasource.driver-class-name=org.postgresql.Driver', config)
        if fixed != config:
            saved = backup / 'application.properties'
            if not saved.exists(): shutil.copy2(properties, saved)
            properties.write_text(fixed, encoding='utf-8')
            print('Fixed PostgreSQL driver in',properties.relative_to(root))
print('Finished. Original source backups:',backup)
print('The original 3D scene and models have not been replaced.')
