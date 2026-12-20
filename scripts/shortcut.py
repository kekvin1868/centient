#!/usr/bin/env python3
"""Builds the "Send to Centient" Shortcut (catch-notification slice A, shortcut-guide.md) as a file.

    python3 scripts/shortcut.py <folder>    -> <folder>/Send to Centient.shortcut, signed

Opening the signed file on the Mac adds it to Shortcuts (iCloud syncs it to the iPhone). Whoever adds it from
the iCloud link is asked for the setup code (Import Question on step 1), so step 1 is never left empty.
"""
import plistlib
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path

URL = "https://cts.kevin-hartono1868.workers.dev/api/inbox/banner"
WAITING = "Centient waiting.txt"  # in the Shortcuts folder
OBJ = "\ufffc"  # where a variable sits inside a text field


def uid():
    return str(uuid.uuid4()).upper()


# What each step's result is called in the editor. A step is referred to by its key here: out("banner").
NAMES = {
    "setup": "Setup code", "split": "Split Text", "gid": "Gate id", "gsec": "Gate secret", "pkey": "Your key",
    "banner": "Banner", "at": "Caught at", "dict": "Dictionary",
    "old": "File", "oldtext": "Text", "all": "To send", "saved": "File", "savedtext": "Text", "lines": "Split Text",
    "item": "Dictionary", "res": "Contents of URL", "reply": "Text", "status": "Dictionary Value",
    "sum": "Dictionary Value", "left": "Left",
}
IDS = {step: uid() for step in NAMES}


def out(step):
    return {"Type": "ActionOutput", "OutputUUID": IDS[step], "OutputName": NAMES[step]}


REPEAT_ITEM = {"Type": "Variable", "VariableName": "Repeat Item"}
INPUT = {"Type": "ExtensionInput"}
NOW = {"Type": "CurrentDate"}
LEFT = {"Type": "Variable", "VariableName": "Still waiting"}


def key(k):
    return [{"Type": "WFDictionaryValueVariableAggrandizement", "DictionaryKey": k}]


# "If … is <text>" only keeps its text when the value is read as text; a bare Dictionary Value drops it.
AS_TEXT = [{"Type": "WFCoercionVariableAggrandizement", "CoercionItemClass": "WFStringContentItem"}]


def att(v, aggr=None):
    """A variable on its own, as a step's input; `aggr` = how to read it (AS_TEXT, or one key of a dictionary)."""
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
    """A table of names and variables: a dictionary, headers or a JSON body."""
    return {
        "Value": {
            "WFDictionaryFieldValueItems": [
                {"WFItemType": 0, "WFKey": tok(k), "WFValue": tok(v)} for k, v in pairs
            ]
        },
        "WFSerializationType": "WFDictionaryFieldValue",
    }


def act(ident, **params):
    return {"WFWorkflowActionIdentifier": f"is.workflow.actions.{ident}", "WFWorkflowActionParameters": params}


IS, CONTAINS = 4, 99
START, OTHERWISE, END = 0, 1, 2


def if_(group, mode, **p):
    return act("conditional", GroupingIdentifier=group, WFControlFlowMode=mode, **p)


def cond(group, var, condition, text):
    return if_(group, START, WFInput={"Type": "Variable", "Variable": var}, WFCondition=condition,
               WFConditionalActionString=text)


def save(step):
    """Writes a step's text over the waiting file."""
    return act("documentpicker.save", WFInput=att(out(step)), WFAskWhereToSave=False,
               WFFileDestinationPath=tok(WAITING), WFSaveFileOverwrite=True)


def read_waiting(file, text):
    """The waiting file's text (empty when there is no file yet); the two step keys it fills."""
    return [
        act("documentpicker.open", WFGetFilePath=tok(WAITING), WFShowFilePicker=False, WFFileErrorIfNotFound=False,
            UUID=IDS[file]),
        act("detect.text", WFInput=att(out(file)), UUID=IDS[text]),
    ]


def reply_value(name, step):
    return act("getvalueforkey", WFInput=att(out("res")), WFDictionaryKey=name, WFGetDictionaryValueType="Value",
               UUID=IDS[step])


def notify(*body):
    return act("notification", WFNotificationActionTitle="Centient", WFNotificationActionBody=tok(*body))


G = {n: uid() for n in ("each", "line", "answered", "review", "dup", "failed")}

actions = [
    # The setup code: gate id | gate secret | personal key. Asked for while adding (import question below).
    act("gettext", WFTextActionText=tok(""), UUID=IDS["setup"], CustomOutputName="Setup code"),
    act("text.split", text=att(out("setup")), WFTextSeparator="Custom", WFTextCustomSeparator="|", UUID=IDS["split"]),
    *[
        act("getitemfromlist", WFInput=att(out("split")), WFItemSpecifier="Item At Index", WFItemIndex=i,
            UUID=IDS[part], CustomOutputName=NAMES[part])
        for i, part in enumerate(("gid", "gsec", "pkey"), start=1)
    ],
    # The banner and when it was caught, as one line of JSON.
    act("gettext", WFTextActionText=tok(att(INPUT)), UUID=IDS["banner"], CustomOutputName="Banner"),
    act("format.date", WFDate=tok(att(NOW)), WFDateFormatStyle="ISO 8601", WFISO8601IncludeTime=True,
        UUID=IDS["at"], CustomOutputName="Caught at"),
    act("dictionary", WFItems=fields([("text", att(out("banner"))),
                                      ("at", att(out("at")))]), UUID=IDS["dict"]),
    # Saved under the older waiting ones before sending: no signal stops the shortcut, the file keeps them all.
    # One file, rewritten: Delete Files asks the person every time, which an automation can't have.
    # ponytail: two runs at once can overwrite each other's line; each still sends its own, so a banner is lost
    # only if that send fails too.
    *read_waiting("old", "oldtext"),
    act("gettext", WFTextActionText=tok(att(out("oldtext")), "\n", att(out("dict"))),
        UUID=IDS["all"], CustomOutputName="To send"),
    save("all"),
    # Read back, so what is sent always comes from the file: iOS asks once, not again when the source changes.
    *read_waiting("saved", "savedtext"),
    act("text.split", text=att(out("savedtext")), WFTextSeparator="New Lines", UUID=IDS["lines"]),
    act("repeat.each", WFInput=att(out("lines")), GroupingIdentifier=G["each"],
        WFControlFlowMode=START),
    cond(G["line"], att(REPEAT_ITEM, AS_TEXT), CONTAINS, "{"),  # skips the heading and empty lines
    act("detect.dictionary", WFInput=att(REPEAT_ITEM), UUID=IDS["item"]),
    act("downloadurl", WFURL=URL, WFHTTPMethod="POST", ShowHeaders=True,
        WFHTTPHeaders=fields([
            ("CF-Access-Client-Id", att(out("gid"))),
            ("CF-Access-Client-Secret", att(out("gsec"))),
            ("X-Centient-Key", att(out("pkey"))),
        ]),
        WFHTTPBodyType="JSON",
        WFJSONValues=fields([
            ("text", att(out("item"), key("text"))),
            ("at", att(out("item"), key("at"))),
        ]), UUID=IDS["res"]),
    # Read as text first: a web page (Cloudflare's login, wrong keys) read as a dictionary stops the shortcut.
    act("detect.text", WFInput=att(out("res")), UUID=IDS["reply"]),
    # Centient answered (review / paired / ignored): done with this one.
    cond(G["answered"], att(out("reply")), CONTAINS, '"status"'),
    reply_value("status", "status"),
    cond(G["review"], att(out("status"), AS_TEXT), IS, "review"),
    reply_value("summary", "sum"),
    notify(att(out("sum")), " is waiting in Centient's Inbox"),
    if_(G["review"], END),
    if_(G["answered"], OTHERWISE),
    # DUPLICATE: Centient has it already. Anything else (wrong code, Cloudflare's login page): keep it.
    cond(G["dup"], att(out("reply")), CONTAINS, '"DUPLICATE"'),
    if_(G["dup"], OTHERWISE),
    act("appendvariable", WFInput=att(REPEAT_ITEM), WFVariableName="Still waiting"),
    if_(G["dup"], END),
    if_(G["answered"], END),
    if_(G["line"], END),
    act("repeat.each", GroupingIdentifier=G["each"], WFControlFlowMode=END),
    # The file now holds only what Centient didn't take (the heading keeps it from being empty).
    act("gettext", WFTextActionText=tok("Payments waiting for Centient\n", att(LEFT)), UUID=IDS["left"],
        CustomOutputName="Left"),
    save("left"),
    cond(G["failed"], att(out("left")), CONTAINS, "{"),
    notify("Couldn't reach Centient. Kept on your phone; it goes with the next payment. "
           "Still failing? Settings → Connect iPhone again."),
    if_(G["failed"], END),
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
    if len(sys.argv) != 2:
        sys.exit("usage: python3 scripts/shortcut.py <folder>")
    signed = Path(sys.argv[1]) / "Send to Centient.shortcut"
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "unsigned.shortcut"
        raw.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
        subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", raw, "--output", signed], check=True)
    print(signed.resolve())
