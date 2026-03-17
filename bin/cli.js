#!/usr/bin/env node

const express = require('express');
const fs = require('fs');
const path = require('path');
const open = require('open');
const crypto = require('crypto');

const app = express();
const port = 8000;

// 1. 生成随机 Token 🛡️
const token = crypto.randomBytes(16).toString('hex');
const startTime = new Date().toLocaleString();

// 2. Token 校验中间件
app.use((req, res, next) => {
    const userToken = req.query.token;
    if (req.path.startsWith('/api/') || req.path === '/' || req.path === '/index.html') {
        if (userToken !== token) {
            return res.status(403).send('<h1>403 Forbidden</h1><p>Access denied. Valid token required.</p>');
        }
    }
    next();
});

app.use(express.static(path.join(__dirname, '..')));

// API: 仅获取文件列表（不包含内容）
app.get('/api/files', (req, res) => {
    const sessionsDir = process.cwd();
    
    fs.readdir(sessionsDir, (err, files) => {
        if (err) return res.status(500).json({ error: 'Failed to read directory' });

        const validFiles = files.filter(f => f.endsWith('.jsonl') || f.includes('.jsonl.reset.') || f.includes('.jsonl.deleted.'));
        const fileList = [];

        validFiles.forEach(file => {
            const filePath = path.join(sessionsDir, file);
            try {
                const stats = fs.statSync(filePath);
                
                // 仅读取文件开头一小部分来提取标题和元数据，避免全量读取 ⚡
                const fd = fs.openSync(filePath, 'r');
                const buffer = Buffer.alloc(4096); // 只读 4KB
                fs.readSync(fd, buffer, 0, 4096, 0);
                fs.closeSync(fd);
                const partialContent = buffer.toString('utf-8');
                
                let timestamp = stats.mtimeMs;
                const firstLine = partialContent.split('\n').find(l => l.trim().startsWith('{'));
                if (firstLine) {
                    try {
                        const data = JSON.parse(firstLine);
                        if (data.timestamp) {
                            const dateObj = new Date(data.timestamp);
                            if (!isNaN(dateObj.getTime())) timestamp = dateObj.getTime();
                        }
                    } catch (e) {}
                }

                fileList.push({
                    name: file,
                    size: stats.size,
                    timestamp: timestamp
                });
            } catch (err) {
                console.error(`Error processing header for ${file}:`, err);
            }
        });

        // 后端保持大排序，前端再细分
        fileList.sort((a, b) => b.timestamp - a.timestamp);
        res.json(fileList);
    });
});

// API: 按需获取单个文件的全量内容
app.get('/api/file/content', (req, res) => {
    const fileName = req.query.name;
    if (!fileName) return res.status(400).json({ error: 'Missing name' });

    const sessionsDir = process.cwd();
    const filePath = path.join(sessionsDir, fileName);

    // 安全检查：防止目录穿越
    if (!filePath.startsWith(sessionsDir) || fileName.includes('..')) {
        return res.status(403).json({ error: 'Access denied' });
    }

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'File not found' });
    }

    try {
        const content = fs.readFileSync(filePath, 'utf-8');
        res.json({ name: fileName, content: content });
    } catch (err) {
        res.status(500).json({ error: 'Failed to read file' });
    }
});

const hostname = '127.0.0.1';
app.listen(port, hostname, async () => {
    const accessUrl = `http://${hostname}:${port}/?token=${token}`;
    console.log(`\n🚀 OpenClaw Session UI - 高性能安全版`);
    console.log(`=========================================`);
    console.log(`访问地址: \x1b[32m${accessUrl}\x1b[0m`);
    console.log(`=========================================\n`);
    try { await open(accessUrl); } catch (e) {}
});
