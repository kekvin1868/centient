#!/usr/bin/env python3
"""Builds the "Send to Centient" Shortcut (catch-notification slice A, shortcut-guide.md) as a file.

    python3 scripts/shortcut.py            -> scratch .shortcut, then signed "Send to Centient.shortcut"

Opening the signed file on the Mac adds it to Shortcuts (iCloud syncs it to the iPhone). Whoever adds it from
the iCloud link is asked for the setup code (Import Question on step 1), so step 1 is never left empty.
"""
import plistlib
import subprocess
import sys
import uuid
from pathlib import Path

URL = "https://cts.kevin-hartono1868.workers.dev/api/inbox/banner"
WAITING = "Centient waiting.txt"  # in the Shortcuts folder
OBJ = "\ufffc"  # where a variable sits inside a text field


def uid():
    return str(uuid.uuid4()).upper()


def out(u, name):
    return {"Type": "ActionOutput", "OutputUUID": u, "OutputName": name}


REPEAT_ITEM = {"Type": "Variable", "VariableName": "Repeat Item"}
INPUT = {"Type": "ExtensionInput"}
NOW = {"Type": "CurrentDate"}


def key(k):
    return [{"Type": "WFDictionaryValueVariableAggrandizement", "DictionaryKey": k}]


# "If … is <text>" only keeps its text when the value is read as text; a bare Dictionary Value drops it.
AS_TEXT = [{"Type": "WFCoercionVariableAggrandizement", "CoercionItemClass": "WFStringContentItem"}]


def att(v, aggr=None):
    v = dict(v)
    if aggr:
        v["Aggrandizements"] = aggr
    return {"Value": v, "WFSerializationType": "WFTextTokenAttachment"}


def tok(*parts):
    """Text with variables: plain strings and att(...) pieces in order."""
    s, ranges = "", {}
    for p in parts:
        if isinstance(p, str):
            s += p
        else:
            ranges[f"{{{len(s.encode('utf-16-le')) // 2}, 1}}"] = p["Value"]
            s += OBJ
    return {"Value": {"string": s, "attachmentsByRange": ranges}, "WFSerializationType": "WFTextTokenString"}


def fields(pairs):
    return {
        "Value": {
            "WFDictionaryFieldValueItems": [
                {"WFItemType": 0, "WFKey": tok(k), "WFValue": v if isinstance(v, dict) else tok(v)} for k, v in pairs
            ]
        },
        "WFSerializationType": "WFDictionaryFieldValue",
    }


def act(ident, **params):
    return {"WFWorkflowActionIdentifier": f"is.workflow.actions.{ident}", "WFWorkflowActionParameters": params}


IS, CONTAINS = 4, 99


def if_(group, mode, **p):
    return act("conditional", GroupingIdentifier=group, WFControlFlowMode=mode, **p)


def cond(group, var, condition, text=None):
    p = {"WFInput": {"Type": "Variable", "Variable": var}, "WFCondition": condition}
    if text is not None:
        p["WFConditionalActionString"] = text
    return if_(group, 0, **p)


def save(v):
    return act("documentpicker.save", WFInput=att(v), WFAskWhereToSave=False,
               WFFileDestinationPath=tok(WAITING), WFSaveFileOverwrite=True)


U = {n: uid() for n in "setup split gid gsec pkey banner at dict old oldtext all saved savedtext lines item res reply status sum left".split()}
G = {n: uid() for n in ("each", "line", "answered", "review", "dup", "failed")}
LEFT = {"Type": "Variable", "VariableName": "Still waiting"}

actions = [
    # The setup code: gate id | gate secret | personal key. Asked for while adding (import question below).
    act("gettext", WFTextActionText=tok(""), UUID=U["setup"], CustomOutputName="Setup code"),
    act("text.split", text=att(out(U["setup"], "Setup code")), WFTextSeparator="Custom",
        WFTextCustomSeparator="|", UUID=U["split"]),
    *[
        act("getitemfromlist", WFInput=att(out(U["split"], "Split Text")), WFItemSpecifier="Item At Index",
            WFItemIndex=i, UUID=U[u], CustomOutputName=name)
        for i, u, name in ((1, "gid", "Gate id"), (2, "gsec", "Gate secret"), (3, "pkey", "Your key"))
    ],
    # The banner and when it was caught, as one line of JSON.
    act("gettext", WFTextActionText=tok(att(INPUT)), UUID=U["banner"], CustomOutputName="Banner"),
    act("format.date", WFDate=tok(att(NOW)), WFDateFormatStyle="ISO 8601", WFISO8601IncludeTime=True,
        UUID=U["at"], CustomOutputName="Caught at"),
    act("dictionary", WFItems=fields([("text", tok(att(out(U["banner"], "Banner")))),
                                      ("at", tok(att(out(U["at"], "Caught at"))))]), UUID=U["dict"]),
    # Saved under the older waiting ones before sending: no signal stops the shortcut, the file keeps them all.
    # One file, rewritten: Delete Files asks the person every time, which an automation can't have.
    # ponytail: two runs at once can overwrite each other's line; each still sends its own, so a banner is lost
    # only if that send fails too.
    act("documentpicker.open", WFGetFilePath=tok(WAITING), WFShowFilePicker=False,
        WFFileErrorIfNotFound=False, UUID=U["old"]),
    act("detect.text", WFInput=att(out(U["old"], "File")), UUID=U["oldtext"]),
    act("gettext", WFTextActionText=tok(att(out(U["oldtext"], "Text")), "\n", att(out(U["dict"], "Dictionary"))),
        UUID=U["all"], CustomOutputName="To send"),
    save(out(U["all"], "To send")),
    # Read back, so what is sent always comes from the file: iOS asks once, not again when the source changes.
    act("documentpicker.open", WFGetFilePath=tok(WAITING), WFShowFilePicker=False,
        WFFileErrorIfNotFound=False, UUID=U["saved"]),
    act("detect.text", WFInput=att(out(U["saved"], "File")), UUID=U["savedtext"]),
    act("text.split", text=att(out(U["savedtext"], "Text")), WFTextSeparator="New Lines", UUID=U["lines"]),
    act("repeat.each", WFInput=att(out(U["lines"], "Split Text")), GroupingIdentifier=G["each"],
        WFControlFlowMode=0),
    cond(G["line"], att(REPEAT_ITEM, AS_TEXT), CONTAINS, "{"),  # skips the heading and empty lines
    act("detect.dictionary", WFInput=att(REPEAT_ITEM), UUID=U["item"]),
    act("downloadurl", WFURL=URL, WFHTTPMethod="POST", ShowHeaders=True,
        WFHTTPHeaders=fields([
            ("CF-Access-Client-Id", tok(att(out(U["gid"], "Gate id")))),
            ("CF-Access-Client-Secret", tok(att(out(U["gsec"], "Gate secret")))),
            ("X-Centient-Key", tok(att(out(U["pkey"], "Your key")))),
        ]),
        WFHTTPBodyType="JSON",
        WFJSONValues=fields([
            ("text", tok(att(out(U["item"], "Dictionary"), key("text")))),
            ("at", tok(att(out(U["item"], "Dictionary"), key("at")))),
        ]), UUID=U["res"]),
    # Read as text first: a web page (Cloudflare's login, wrong keys) read as a dictionary stops the shortcut.
    act("detect.text", WFInput=att(out(U["res"], "Contents of URL")), UUID=U["reply"]),
    # Centient answered (review / paired / ignored): done with this one.
    cond(G["answered"], att(out(U["reply"], "Text")), CONTAINS, '"status"'),
    act("getvalueforkey", WFInput=att(out(U["res"], "Contents of URL")), WFDictionaryKey="status",
        WFGetDictionaryValueType="Value", UUID=U["status"]),
    cond(G["review"], att(out(U["status"], "Dictionary Value"), AS_TEXT), IS, "review"),
    act("getvalueforkey", WFInput=att(out(U["res"], "Contents of URL")), WFDictionaryKey="summary",
        WFGetDictionaryValueType="Value", UUID=U["sum"]),
    act("notification", WFNotificationActionTitle="Centient",
        WFNotificationActionBody=tok(att(out(U["sum"], "Dictionary Value")), " is waiting in Centient's Inbox")),
    if_(G["review"], 2),
    if_(G["answered"], 1),
    # DUPLICATE: Centient has it already. Anything else (wrong code, Cloudflare's login page): keep it.
    cond(G["dup"], att(out(U["reply"], "Text")), CONTAINS, '"DUPLICATE"'),
    if_(G["dup"], 1),
    act("appendvariable", WFInput=att(REPEAT_ITEM), WFVariableName="Still waiting"),
    if_(G["dup"], 2),
    if_(G["answered"], 2),
    if_(G["line"], 2),
    act("repeat.each", GroupingIdentifier=G["each"], WFControlFlowMode=2),
    # The file now holds only what Centient didn't take (the heading keeps it from being empty).
    act("gettext", WFTextActionText=tok("Payments waiting for Centient\n", att(LEFT)), UUID=U["left"],
        CustomOutputName="Left"),
    save(out(U["left"], "Left")),
    cond(G["failed"], att(out(U["left"], "Left")), CONTAINS, "{"),
    act("notification", WFNotificationActionTitle="Centient", WFNotificationActionBody=tok(
        "Couldn't reach Centient. Kept on your phone; it goes with the next payment. "
        "Still failing? Settings → Connect iPhone again.")),
    if_(G["failed"], 2),
    act("nothing"),  # hands nothing back, so iOS has no "output 1 text item?" to ask
]

workflow = {
    "WFWorkflowActions": actions,
    "WFWorkflowClientVersion": "3036.0.4",
    "WFWorkflowMinimumClientVersion": 900,
    "WFWorkflowMinimumClientVersionString": "900",
    "WFWorkflowIcon": {"WFWorkflowIconStartColor": 431817727, "WFWorkflowIconGlyphNumber": 59511},
    "WFWorkflowImportQuestions": [{
        "ActionIndex": 0, "Category": "Parameter", "ParameterKey": "WFTextActionText", "DefaultValue": "",
        "Text": "Paste the setup code from Centient (Settings → Auto-log payments → Connect iPhone).",
    }],
    "WFWorkflowHasShortcutInputVariables": True,
    "WFWorkflowInputContentItemClasses": ["WFStringContentItem", "WFGenericFileContentItem"],
    "WFWorkflowOutputContentItemClasses": [],
    "WFWorkflowTypes": [],
    "WFQuickActionSurfaces": [],
}

if __name__ == "__main__":
    dest = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    raw = dest / "send-to-centient.unsigned.shortcut"
    raw.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
    signed = dest / "Send to Centient.shortcut"
    subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", raw, "--output", signed], check=True)
    print(signed.resolve())
