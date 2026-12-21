"""Prepare an isolated, synthetic-only process copy for AI Studio."""
from pathlib import Path
import argparse
import hashlib
import shutil
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path, help="new, non-existing local directory")
parser.add_argument("--fixture", choices=("basic", "edge", "date", "date1904", "phone", "numeric", "numeric-boundary", "exponent", "boolean", "boolean-both", "formula", "stale-formula", "functional", "functional-shared", "cr-entity"), default="basic")
args = parser.parse_args()
dest = args.directory.resolve()
source = (root.parent / "v2.rmp").read_bytes()
if hashlib.sha256(source).hexdigest() != "a3d7b1478fe5dd8b2c422c17389e6758df0d2c38a3f5e715f170ac51b7fc156c":
    raise SystemExit("Unreviewed RMP")
fixtures = {
    "basic": ("synthetic-input.xlsx", "2b072801cdbf9ba06bfa2ceaa9cfafcf97c6c75acec886f930761062c6a186a0"),
    "edge": ("synthetic-edge-input.xlsx", "c83f6f19d51e46e091fdc026560db88a2db6cc74332b440b4fcd0933c15fcdf7"),
    "date": ("synthetic-date-input.xlsx", "19150cfa915577d2b37e8ee8d712f4ac981c5c4900a5c19db3172e994523a2f1"),
    "date1904": ("synthetic-date1904-input.xlsx", "e7db0f12d909b443223538438b8b9b90f35613aca3b640c3117d3272e4b4ff97"),
    "phone": ("synthetic-phone-input.xlsx", "e8637262b11660c9f524c8bc00c2a3db4f70f2347ffa2d8e22f5f2b2a54fd232"),
    "numeric": ("synthetic-numeric-input.xlsx", "3024033d5c5e889aba3c5d1c61296b4fa70f5ef80c91c990bb793bcf48e43cb4"),
    "numeric-boundary": ("synthetic-numeric-boundary-input.xlsx", "f27a89c32b34f3da6b9ee847de3f86a5fdd84fff56e021e9ecb7530319e8c1cb"),
    "exponent": ("synthetic-exponent-input.xlsx", "a5c319df05fb46ab37ad43a0820f46b87c03dcf52199eff4f4ba957364ebabcc"),
    "boolean": ("synthetic-boolean-input.xlsx", "8801c644e7af3d25b13bb18eeb7e58bb983601906894f59077c6fc8ec445b037"),
    "boolean-both": ("synthetic-boolean-both-input.xlsx", "79bc6e428dd7b1b85d0a0200775f51612eea105ff4c593d20d54dbd5077d50fe"),
    "formula": ("synthetic-formula-input.xlsx", "51e877f6952fa27f8821830074f8ffe4761a9f7270a2054f63e70a1fa06aef33"),
    "stale-formula": ("synthetic-stale-formula-input.xlsx", "0cab1ab2160dfdda4984d3cea788bdc0b96b61799a5c472ecaf1995c76f9c808"),
    "functional": ("synthetic-functional-input.xlsx", "3ba0f64a4001a132f9d3a5957c7cae12841563c5b7f67b9a91dbecef9d1a4335"),
    "functional-shared": ("synthetic-functional-shared-input.xlsx", "263f9f88cff744409dd6caad80df1240b20c380ef87a0b7ee0039b4710242cb2"),
    "cr-entity": ("synthetic-cr-entity-input.xlsx", "70b76855b0ea04ffa9d4164d81cae57828c91986bbe5b50204520d3c83bed550"),
}
fixture_name, fixture_hash = fixtures[args.fixture]
fixture = root / "fixtures" / fixture_name
if hashlib.sha256(fixture.read_bytes()).hexdigest() != fixture_hash:
    raise SystemExit("Unreviewed fixture")
tree = ET.fromstring(source)
for operator, key, name in [
    ("read_excel", "excel_file", "synthetic-input.xlsx"),
    ("write_excel", "excel_file", "writer.xlsx"),
    ("write_file", "filename", "rapidminer.xlsx"),
]:
    params = tree.findall(f".//operator[@class='{operator}']/parameter[@key='{key}']")
    if len(params) != 1:
        raise SystemExit("Unexpected file parameter")
    params[0].set("value", str(dest / name))
dest.mkdir(mode=0o700)
shutil.copyfile(fixture, dest / "synthetic-input.xlsx")
ET.ElementTree(tree).write(dest / "synthetic.rmp", encoding="utf-8", xml_declaration=True)
print(dest)
