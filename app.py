from threading import Lock

from flask import Flask, Response, jsonify, render_template, request
from manuscript import check_sources, read_pages, scan

from citeguard import verify


app = Flask(__name__, static_folder="dist", static_url_path="/ui")
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024
verification_lock = Lock()


def failure(message, status, claim=""):
    if request.path.startswith("/api/"):
        return jsonify(error=message), status
    return render_template("index.html", claim=claim, error=message), status


@app.post("/api/scan")
def scan_manuscript():
    upload = request.files.get("manuscript")
    if not upload:
        return failure("Choose a manuscript PDF.", 400)
    data = upload.read()
    try:
        pages = read_pages(data)
        rows = scan(pages)
    except ValueError as error:
        return failure(str(error), 400)
    attachments = {file.filename: file.read() for file in request.files.getlist("papers")}
    online = request.form.get("online") == "true"

    def report():
        yield app.json.dumps(dict(rows=rows, pages=len(pages), blank=pages.count(""))) + "\n"
        for update in check_sources(rows, data, attachments, online, verification_lock):
            yield app.json.dumps(update) + "\n"
        yield '{"done":true}\n'

    return Response(report(), mimetype="application/x-ndjson")


@app.post("/api/verify")
@app.route("/", methods=["GET", "POST"])
def index():
    if request.method == "GET":
        return app.send_static_file("index.html")

    claim = request.form.get("claim", "").strip()
    source = request.files.get("source")
    if not claim or len(claim) > 1000 or not source or not source.filename:
        return failure("Enter a claim of up to 1,000 characters and select a source PDF.", 400, claim)

    try:
        with verification_lock:
            pdf = source.read()
            if b"%PDF-" not in pdf[:1024]:
                return failure("Choose a valid PDF file.", 400, claim)
            verdict, evidence = verify(claim, pdf)
    except ValueError as error:
        return failure(str(error), 400, claim)
    except (ImportError, OSError, RuntimeError):
        app.logger.exception("Verification failed")
        return failure("The verification models could not run. Check the server log for details.", 503, claim)

    if request.path == "/api/verify":
        return jsonify(verdict=verdict, evidence=evidence)
    return render_template(
        "index.html", claim=claim, verdict=verdict, evidence=evidence,
        filename=source.filename,
    )


@app.errorhandler(413)
def upload_too_large(_error):
    return failure("Choose a PDF smaller than 20 MB.", 413)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5050)
