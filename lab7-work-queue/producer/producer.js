const http = require("http");
const fs = require("fs");

const PORT = Number(process.env.PORT || 8080);
const MEDIA_PATH = process.env.MEDIA_PATH || "/media";

const server = http.createServer((req, res) => {
    if (req.url === "/healthz") {
        res.writeHead(200);
        res.end("OK");
        return;
    }

    if (req.url !== "/items") {
        res.writeHead(404);
        res.end("Not Found");
        return;
    }

    fs.readdir(MEDIA_PATH, { withFileTypes: true }, (error, entries) => {
        if (error) {
            res.writeHead(500);
            res.end(JSON.stringify({ error: error.message }));
            return;
        }

        const items = entries
            .filter(entry =>
                entry.isFile() &&
                entry.name.toLowerCase().endsWith(".mp4")
            )
            .map(entry => entry.name)
            .sort();

        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
            kind: "ItemList",
            apiVersion: "v1",
            items: items
        }));
    });
});

server.listen(PORT, "0.0.0.0", () => {
    console.log(`Producer server started on port ${PORT}`);
    console.log(`Media directory: ${MEDIA_PATH}`);
});
