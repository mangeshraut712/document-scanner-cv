/**
 * Document Scanner - Interactive Web Demo
 * Modern JavaScript with smooth animations and enhanced UX
 * Author: Mangesh Raut | CV583 Final Project
 */

class DocumentScanner {
    constructor() {
        this.inputImage = null;
        this.imageData = null;
        this.edgeImage = null;
        this.corners = [];
        this.edgeThreshold = 100;
        this.houghAccumulator = null;
        
        this.init();
    }
    
    init() {
        this.setupAnimations();
        this.setupEventListeners();
    }
    
    // ===== Animations =====
    setupAnimations() {
        const observerOptions = {
            root: null,
            rootMargin: '0px',
            threshold: 0.1
        };
        
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('animated');
                }
            });
        }, observerOptions);
        
        document.querySelectorAll('[data-animate]').forEach(el => {
            observer.observe(el);
        });
    }
    
    scrollBehavior() {
        return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    }

    // ===== Event Listeners =====
    setupEventListeners() {
        // File upload
        const uploadBox = document.getElementById('uploadBox');
        const imageInput = document.getElementById('imageInput');
        
        uploadBox.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadBox.style.borderColor = 'var(--foreground)';
        });
        
        uploadBox.addEventListener('dragleave', () => {
            uploadBox.style.borderColor = 'var(--border)';
        });
        
        uploadBox.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadBox.style.borderColor = 'var(--border)';
            if (e.dataTransfer.files.length) {
                this.loadImage(e.dataTransfer.files[0]);
            }
        });
        
        imageInput.addEventListener('change', () => {
            const file = imageInput.files[0];
            if (file) {
                imageInput.value = '';
                this.loadImage(file);
            }
        });
        
        // Example buttons
        document.querySelectorAll('.example-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const exampleNum = e.currentTarget.dataset.example;
                this.loadExampleImage(exampleNum);
            });
        });
        
        // Process button
        document.getElementById('processBtn').addEventListener('click', () => {
            this.processImage();
        });
        
        // Edge threshold slider
        const slider = document.getElementById('edgeThreshold');
        slider.addEventListener('input', (e) => {
            this.edgeThreshold = parseInt(e.target.value);
            document.getElementById('thresholdValue').textContent = this.edgeThreshold;
            if (this.imageData) {
                this.detectEdges();
            }
        });
        slider.addEventListener('change', () => {
            // Refresh processed overlays once the threshold adjustment is committed.
            if (this.houghAccumulator) {
                this.computeHoughTransform();
                this.detectLines();
            }
        });

        // Corner canvas interaction
        const cornerCanvas = document.getElementById('cornerCanvas');
        cornerCanvas.addEventListener('click', (e) => {
            this.handleCornerClick(e);
        });
        
        const form = document.getElementById('cornerForm');
        form.addEventListener('input', () => this.updateCornerMarker());
        form.addEventListener('submit', event => {
            event.preventDefault();
            if (!this.inputImage || this.corners.length >= 4) return;
            const x = document.getElementById('cornerX');
            const y = document.getElementById('cornerY');
            this.markCorner(x.valueAsNumber, y.valueAsNumber);
            if (this.corners.length === 4) {
                document.getElementById('pageFormat').focus();
            } else {
                x.focus();
                x.select();
            }
        });

        document.getElementById('undoCorner').addEventListener('click', () => this.undoCorner());
        document.getElementById('pageFormat').addEventListener('change', () => {
            if (this.inputImage && this.corners.length === 4) this.rectifyImage();
        });

        // Reset corners button
        document.getElementById('resetCorners').addEventListener('click', () => {
            this.resetCorners();
        });
        
        // Download button
        document.getElementById('downloadBtn').addEventListener('click', () => {
            this.downloadResult();
        });
    }
    
    // ===== Image Loading =====
    showStatus(message) {
        const status = document.querySelector?.('#scanStatus');
        if (status) status.textContent = message;
        else if (message) globalThis.alert?.(message);
    }

    loadImage(file) {
        if (file.type && !['image/png', 'image/jpeg'].includes(file.type)) {
            this.showStatus('Choose a PNG or JPG image up to 10 MB.');
            return;
        }
        if (file.size > 10_000_000) {
            this.showStatus('This image exceeds the 10 MB upload limit. Please choose a smaller file.');
            return;
        }
        const selection = Symbol();
        this.imageSelection = selection;
        const showUploadError = () => {
            if (selection !== this.imageSelection) return;
            this.showStatus('The selected file could not be decoded as an image. Please choose a valid image file.');
        };
        const reader = new FileReader();
        reader.onerror = showUploadError;
        reader.onload = (e) => {
            if (selection !== this.imageSelection) return;
            const img = new Image();
            img.onload = () => {
                if (selection !== this.imageSelection) return;
                this.inputImage = img;
                this.showPipeline();
                this.displayOriginalImage();
                this.resetCorners();
            };
            img.onerror = showUploadError;
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }
    
    loadExampleImage(num) {
        const selection = Symbol();
        this.imageSelection = selection;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            if (selection !== this.imageSelection) return;
            this.inputImage = img;
            this.showPipeline();
            this.displayOriginalImage();
            this.setExampleCorners(num);
            this.rectifyImage();
        };
        img.onerror = () => {
            if (selection !== this.imageSelection) return;
            console.error('Failed to load example image');
            alert('Could not load example image. Please upload your own image.');
        };
        img.src = `examples/input${num}.png`;
    }
    
    setExampleCorners(num) {
        if (num === '1') {
            this.corners = [
                { x: 140, y: 81 },
                { x: 410, y: 93 },
                { x: 400, y: 473 },
                { x: 24, y: 411 }
            ];
        } else {
            this.corners = [
                { x: 30, y: 229 },
                { x: 571, y: 151 },
                { x: 727, y: 860 },
                { x: 132, y: 985 }
            ];
        }
        this.updateCornerDisplay();
    }
    
    showPipeline() {
        const pipeline = document.getElementById('pipeline');
        pipeline.style.display = 'block';
        const analysis = pipeline.querySelector?.('.analysis');
        if (analysis) {
            analysis.open = false;
            for (const layer of analysis.querySelectorAll('canvas')) {
                layer.getContext('2d').clearRect(0, 0, layer.width, layer.height);
            }
        }
        pipeline.focus?.({ preventScroll: true });
        pipeline.scrollIntoView({ behavior: this.scrollBehavior(), block: 'start' });
    }
    
    drawPreview(canvas, ctx) {
        const { width, height } = this.inputImage;
        const longest = Math.max(600, width, height);
        // Use the same integer bounds for drawing, reading pixels and marking corners.
        canvas.width = Math.max(1, Math.floor(width * 600 / longest));
        canvas.height = Math.max(1, Math.floor(height * 600 / longest));
        ctx.drawImage(this.inputImage, 0, 0, canvas.width, canvas.height);
    }

    displayOriginalImage() {
        const canvas = document.getElementById('originalCanvas');
        const ctx = canvas.getContext('2d');
        
        this.drawPreview(canvas, ctx);
        
        this.imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        this.showStatus('');
        this.edgeImage = null;
        this.houghAccumulator = null;
        for (const id of ['edgeCanvas', 'houghCanvas', 'linesCanvas']) {
            const previous = document.getElementById(id);
            previous.width = canvas.width;
            previous.height = canvas.height;
        }
    }
    
    // ===== Image Processing =====
    processImage() {
        if (!this.inputImage) {
            alert('Please upload an image first!');
            return;
        }
        
        // Add loading state
        const btn = document.getElementById('processBtn');
        const buttonContent = btn?.innerHTML;
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="loading-spinner"></span> Processing...';
        }

        // Use setTimeout to allow UI to update
        setTimeout(() => {
            try {
                this.detectEdges();
                this.computeHoughTransform();
                this.detectLines();
                this.updateCornerDisplay({ refreshForm: false });
            } catch (error) {
                console.error('Scanner processing failed', error);
                alert('Could not process this image. Try again or choose another image.');
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = buttonContent;
                }
            }
        }, 50);
    }
    
    detectEdges() {
        const canvas = document.getElementById('edgeCanvas');
        const ctx = canvas.getContext('2d');
        
        canvas.width = this.imageData.width;
        canvas.height = this.imageData.height;
        
        // Convert to grayscale
        const gray = this.toGrayscale(this.imageData);
        
        // Apply Gaussian blur
        const blurred = this.gaussianBlur(gray, this.imageData.width, this.imageData.height);
        
        // Sobel edge detection
        const edges = this.sobelEdgeDetection(blurred, this.imageData.width, this.imageData.height);
        
        // Display edges
        const edgeImageData = ctx.createImageData(canvas.width, canvas.height);
        for (let i = 0; i < edges.length; i++) {
            const val = edges[i];
            edgeImageData.data[i * 4] = val;
            edgeImageData.data[i * 4 + 1] = val;
            edgeImageData.data[i * 4 + 2] = val;
            edgeImageData.data[i * 4 + 3] = 255;
        }
        
        ctx.putImageData(edgeImageData, 0, 0);
        this.edgeImage = edges;
    }
    
    toGrayscale(imageData) {
        const gray = new Uint8ClampedArray(imageData.width * imageData.height);
        for (let i = 0; i < gray.length; i++) {
            const r = imageData.data[i * 4];
            const g = imageData.data[i * 4 + 1];
            const b = imageData.data[i * 4 + 2];
            // Composite over the white preview surface without mutating the source pixels.
            const alpha = imageData.data[i * 4 + 3] / 255;
            const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
            gray[i] = Math.round(alpha * luminance + (1 - alpha) * 255);
        }
        return gray;
    }
    
    gaussianBlur(data, width, height) {
        const result = new Uint8ClampedArray(data.length);
        const weights = [1, 4, 6, 4, 1];
        const half = Math.floor(weights.length / 2);
        
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                let sum = 0;
                let weightSum = 0;
                
                for (let ky = -half; ky <= half; ky++) {
                    for (let kx = -half; kx <= half; kx++) {
                        const ny = y + ky;
                        const nx = x + kx;
                        
                        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
                            const weight = weights[ky + half] * weights[kx + half];
                            sum += data[ny * width + nx] * weight;
                            weightSum += weight;
                        }
                    }
                }
                
                result[y * width + x] = Math.round(sum / weightSum);
            }
        }
        
        return result;
    }
    
    sobelEdgeDetection(data, width, height) {
        const edges = new Uint8ClampedArray(data.length);
        
        const sobelX = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
        const sobelY = [-1, -2, -1, 0, 0, 0, 1, 2, 1];
        
        for (let y = 1; y < height - 1; y++) {
            for (let x = 1; x < width - 1; x++) {
                let gx = 0;
                let gy = 0;
                
                for (let ky = -1; ky <= 1; ky++) {
                    for (let kx = -1; kx <= 1; kx++) {
                        const idx = (y + ky) * width + (x + kx);
                        const kernelIdx = (ky + 1) * 3 + (kx + 1);
                        
                        gx += data[idx] * sobelX[kernelIdx];
                        gy += data[idx] * sobelY[kernelIdx];
                    }
                }
                
                const magnitude = Math.sqrt(gx * gx + gy * gy);
                edges[y * width + x] = magnitude > this.edgeThreshold ? 255 : 0;
            }
        }
        
        return edges;
    }
    
    computeHoughTransform() {
        if (!this.edgeImage) return;
        
        const width = this.imageData.width;
        const height = this.imageData.height;
        const maxRho = Math.sqrt(width * width + height * height);
        const thetaSteps = 180;
        const rhoSteps = Math.ceil(maxRho * 2);
        
        const accumulator = new Array(rhoSteps).fill(0).map(() => new Array(thetaSteps).fill(0));
        
        // Accumulate votes
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (this.edgeImage[y * width + x] > 0) {
                    for (let thetaIdx = 0; thetaIdx < thetaSteps; thetaIdx++) {
                        const theta = (thetaIdx * Math.PI) / 180;
                        const rho = x * Math.cos(theta) + y * Math.sin(theta);
                        const rhoIdx = Math.round(rho + maxRho);
                        
                        if (rhoIdx >= 0 && rhoIdx < rhoSteps) {
                            accumulator[rhoIdx][thetaIdx]++;
                        }
                    }
                }
            }
        }
        
        this.visualizeHoughTransform(accumulator);
        this.houghAccumulator = accumulator;
    }
    
    visualizeHoughTransform(accumulator) {
        const canvas = document.getElementById('houghCanvas');
        const ctx = canvas.getContext('2d');
        
        canvas.width = accumulator[0].length * 2;
        canvas.height = Math.min(accumulator.length, 400);
        
        // Find max value for normalization
        let maxVal = 0;
        for (let i = 0; i < accumulator.length; i++) {
            for (let j = 0; j < accumulator[i].length; j++) {
                maxVal = Math.max(maxVal, accumulator[i][j]);
            }
        }
        
        // Create heatmap
        const imageData = ctx.createImageData(canvas.width, canvas.height);
        const scaleY = accumulator.length / canvas.height;
        const thetaSteps = accumulator[0].length;
        // A displayed row represents a band of rho values; keep its strongest vote.
        for (let y = 0; y < canvas.height; y++) {
            const startY = Math.floor(y * scaleY);
            const endY = y === canvas.height - 1 ? accumulator.length : Math.floor((y + 1) * scaleY);
            for (let theta = 0; theta < thetaSteps; theta++) {
                let value = 0;
                for (let rho = startY; rho < endY; rho++) {
                    value = Math.max(value, accumulator[rho][theta]);
                }
                const intensity = maxVal === 0 ? 0 : Math.floor((value / maxVal) * 255);
                const idx = (y * canvas.width + theta * 2) * 4;
                for (let pixel = idx; pixel < idx + 8; pixel += 4) {
                    imageData.data[pixel] = intensity;
                    imageData.data[pixel + 1] = intensity;
                    imageData.data[pixel + 2] = intensity;
                    imageData.data[pixel + 3] = 255;
                }
            }
        }

        ctx.putImageData(imageData, 0, 0);
    }
    
    detectLines() {
        if (!this.houghAccumulator) return;
        
        const canvas = document.getElementById('linesCanvas');
        const ctx = canvas.getContext('2d');
        
        canvas.width = this.imageData.width;
        canvas.height = this.imageData.height;
        
        // Draw edge image as background
        const edgeCanvas = document.getElementById('edgeCanvas');
        ctx.drawImage(edgeCanvas, 0, 0);
        
        // Find peaks in Hough space
        const peaks = this.findHoughPeaks(6);
        
        // Draw lines
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        
        const maxRho = Math.sqrt(canvas.width * canvas.width + canvas.height * canvas.height);
        
        for (const peak of peaks) {
            const theta = (peak.theta * Math.PI) / 180;
            const rho = peak.rho - maxRho;
            
            if (Math.abs(Math.sin(theta)) > 0.1) {
                const m = -Math.cos(theta) / Math.sin(theta);
                const b = rho / Math.sin(theta);
                
                ctx.beginPath();
                ctx.moveTo(0, b);
                ctx.lineTo(canvas.width, m * canvas.width + b);
                ctx.stroke();
            } else {
                const cosTheta = Math.cos(theta);
                const topX = rho / cosTheta;
                const bottomX = (rho - canvas.height * Math.sin(theta)) / cosTheta;
                ctx.beginPath();
                ctx.moveTo(topX, 0);
                ctx.lineTo(bottomX, canvas.height);
                ctx.stroke();
            }
        }
    }
    
    findHoughPeaks(numPeaks) {
        const accumulator = this.houghAccumulator.map(row => [...row]);
        const peaks = [];
        
        let maxVal = 0;
        for (let i = 0; i < accumulator.length; i++) {
            for (let j = 0; j < accumulator[i].length; j++) {
                maxVal = Math.max(maxVal, accumulator[i][j]);
            }
        }
        
        const threshold = maxVal * 0.5;
        
        for (let i = 0; i < numPeaks; i++) {
            let max = 0;
            let maxRho = 0;
            let maxTheta = 0;
            
            for (let rho = 0; rho < accumulator.length; rho++) {
                for (let theta = 0; theta < accumulator[rho].length; theta++) {
                    if (accumulator[rho][theta] > max) {
                        max = accumulator[rho][theta];
                        maxRho = rho;
                        maxTheta = theta;
                    }
                }
            }
            
            // An all-zero accumulator (no edges) has no lines.
            if (max === 0 || max < threshold) break;
            
            peaks.push({ rho: maxRho, theta: maxTheta, value: max });
            
            // Suppress neighborhood
            for (let dr = -10; dr <= 10; dr++) {
                for (let dt = -10; dt <= 10; dt++) {
                    const r = maxRho + dr;
                    const t = maxTheta + dt;
                    if (r >= 0 && r < accumulator.length && t >= 0 && t < accumulator[0].length) {
                        accumulator[r][t] = 0;
                    } else if (t < 0 || t >= accumulator[0].length) {
                        // theta wraps at 180 with rho negated: (rho, -1) is (-rho, 179).
                        const tw = (t + accumulator[0].length) % accumulator[0].length;
                        const rw = accumulator.length - 1 - r;
                        if (rw >= 0 && rw < accumulator.length) accumulator[rw][tw] = 0;
                    }
                }
            }
        }
        
        return peaks;
    }
    
    // ===== Corner Selection =====
    handleCornerClick(e) {
        if (this.corners.length >= 4) {
            this.resetCorners();
        }
        
        const canvas = document.getElementById('cornerCanvas');
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        
        // The corner canvas is downscaled to at most 600px, but corners are kept in
        // full-resolution image pixels (updateCornerDisplay scales them back down
        // and rectifyImage samples the full-size image), so undo that scale here.
        const x = (e.clientX - rect.left) * scaleX * (this.inputImage.width / canvas.width);
        const y = (e.clientY - rect.top) * scaleY * (this.inputImage.height / canvas.height);
        
        this.markCorner(x, y);
    }

    markCorner(x, y) {
        this.showStatus('');
        this.corners.push({ x, y });
        this.updateCornerDisplay();
        
        if (this.corners.length === 4) {
            this.rectifyImage();
        }
    }
    
    updateCornerMarker() {
        const x = document.getElementById('cornerX');
        const y = document.getElementById('cornerY');
        const marker = document.getElementById('cornerMarker');
        marker.hidden = !x.validity.valid || !y.validity.valid;
        if (!marker.hidden) {
            marker.style.left = `${100 * x.valueAsNumber / this.inputImage.width}%`;
            marker.style.top = `${100 * y.valueAsNumber / this.inputImage.height}%`;
        }
    }

    updateCornerForm(previous) {
        const form = document.getElementById('cornerForm');
        const marker = document.getElementById('cornerMarker');
        form.hidden = this.corners.length === 4;
        if (form.hidden) {
            marker.hidden = true;
            return;
        }

        const { width, height } = this.inputImage;
        const right = width - 1;
        const bottom = height - 1;
        const [name, defaultX, defaultY] = [
            ['Top left', 0, 0], ['Top right', right, 0],
            ['Bottom right', right, bottom], ['Bottom left', 0, bottom]
        ][this.corners.length];
        document.getElementById('cornerPrompt').textContent =
            `${name} · X from 0 to ${right}, Y from 0 to ${bottom}`;
        const x = document.getElementById('cornerX');
        const y = document.getElementById('cornerY');
        x.max = right;
        y.max = bottom;
        x.value = Math.min(right, Math.round(previous?.x ?? defaultX));
        y.value = Math.min(bottom, Math.round(previous?.y ?? defaultY));
        this.updateCornerMarker();
    }

    updateCornerDisplay({ previous, refreshForm = true } = {}) {
        const canvas = document.getElementById('cornerCanvas');
        const ctx = canvas.getContext('2d');
        
        if (refreshForm) this.updateCornerForm(previous);

        this.drawPreview(canvas, ctx);
        const { width, height } = canvas;
        
        // Scale corners
        const scaleX = width / this.inputImage.width;
        const scaleY = height / this.inputImage.height;
        
        // Draw corners and lines
        ctx.fillStyle = '#000000';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        
        for (let i = 0; i < this.corners.length; i++) {
            const corner = this.corners[i];
            const x = corner.x * scaleX;
            const y = corner.y * scaleY;
            
            // Draw point
            ctx.beginPath();
            ctx.arc(x, y, 6, 0, 2 * Math.PI);
            ctx.fill();
            
            // White border
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();
            
            // Draw line to previous point
            if (i > 0) {
                const prevX = this.corners[i - 1].x * scaleX;
                const prevY = this.corners[i - 1].y * scaleY;
                ctx.beginPath();
                ctx.strokeStyle = '#000000';
                ctx.moveTo(prevX, prevY);
                ctx.lineTo(x, y);
                ctx.stroke();
            }
        }
        
        // Close the shape
        if (this.corners.length === 4) {
            const firstX = this.corners[0].x * scaleX;
            const firstY = this.corners[0].y * scaleY;
            const lastX = this.corners[3].x * scaleX;
            const lastY = this.corners[3].y * scaleY;
            ctx.beginPath();
            ctx.strokeStyle = '#000000';
            ctx.moveTo(lastX, lastY);
            ctx.lineTo(firstX, firstY);
            ctx.stroke();
        }
        
        const undo = document.getElementById('undoCorner');
        if (undo) undo.disabled = this.corners.length === 0;
        // Update counter
        document.getElementById('cornerCount').textContent = `${this.corners.length}/4`;
    }
    
    undoCorner() {
        if (!this.corners.length) return;
        const previous = this.corners.pop();
        this.clearResult();
        this.updateCornerDisplay({ previous });
    }

    resetCorners() {
        this.showStatus('');
        this.corners = [];
        if (this.inputImage) {
            this.updateCornerDisplay();
        }
        document.getElementById('cornerCount').textContent = '0/4';
        this.clearResult();
    }

    clearResult() {
        const canvas = document.getElementById('rectifiedCanvas');
        canvas.hidden = true;
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        document.getElementById('downloadBtn').style.display = 'none';
    }
    
    // ===== Rectification =====
    // Solve the unit-square to image homography once, before sampling pixels.
    pageTransform() {
        const points = this.corners;
        if (points.length !== 4) return null;
        // In screen coordinates TL, TR, BR, BL make four positive turns.
        for (let i = 0; i < 4; i++) {
            const a = points[i], b = points[(i + 1) % 4], c = points[(i + 2) % 4];
            const turn = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
            if (!Number.isFinite(turn) || turn <= 0) return null;
        }
        const [a, b, c, d] = points;
        const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
        const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
        const det = dx1 * dy2 - dx2 * dy1;
        const g = (dx3 * dy2 - dx2 * dy3) / det;
        const h = (dx1 * dy3 - dx3 * dy1) / det;
        return {
            x: a.x, xu: b.x * (1 + g) - a.x, xv: d.x * (1 + h) - a.x,
            y: a.y, yu: b.y * (1 + g) - a.y, yv: d.y * (1 + h) - a.y,
            g, h
        };
    }

    rectifyImage() {
        const t = this.pageTransform();
        if (!t) {
            this.resetCorners();
            this.showStatus('Select four distinct corners clockwise from the top left.');
            document.getElementById('cornerCount').textContent =
                'Try again from the top left, clockwise.';
            return;
        }
        const format = document.getElementById('pageFormat')?.value;
        const [outputWidth, outputHeight] = format === 'a4' ? [827, 1169]
            : format === 'landscape' ? [1100, 850] : [850, 1100];
        
        const canvas = document.getElementById('rectifiedCanvas');
        const ctx = canvas.getContext('2d');
        
        canvas.width = outputWidth;
        canvas.height = outputHeight;
        
        // Create source canvas
        const srcCanvas = document.createElement('canvas');
        const srcCtx = srcCanvas.getContext('2d');
        srcCanvas.width = this.inputImage.width;
        srcCanvas.height = this.inputImage.height;
        srcCtx.drawImage(this.inputImage, 0, 0);
        const srcData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
        
        const dstData = ctx.createImageData(outputWidth, outputHeight);
        
        // Inverse sampling keeps straight document edges straight in perspective.
        // Homography roundoff can make a coordinate on the zero edge slightly negative.
        // Allow less than a billionth of a pixel there; actual exterior samples stay clear.
        const edgeTolerance = 1e-9;
        const sampleCount = (dx, dy) =>
            Math.min(8, Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy) - edgeTolerance)));
        // Keep the inward half of each boundary footprint. Clamp only the
        // outward samples to the selected edge so the surrounding desk stays out.
        const offset = (index, count, position, size) => {
            const delta = (index + 0.5) / count - 0.5;
            if (position === 0) return Math.max(0, delta);
            if (position === size - 1) return Math.min(0, delta);
            return delta;
        };
        for (let y = 0; y < outputHeight; y++) {
            const v = y / (outputHeight - 1);
            for (let x = 0; x < outputWidth; x++) {
                const u = x / (outputWidth - 1);
                const w = 1 + t.g * u + t.h * v;
                const imageX = (t.x + t.xu * u + t.xv * v) / w;
                const imageY = (t.y + t.yu * u + t.yv * v) / w;

                if (imageX >= -edgeTolerance && imageX < srcCanvas.width &&
                    imageY >= -edgeTolerance && imageY < srcCanvas.height) {
                    // Local source steps for one output pixel along each page axis.
                    const ux = (t.xu - imageX * t.g) / (w * (outputWidth - 1));
                    const uy = (t.yu - imageY * t.g) / (w * (outputWidth - 1));
                    const vx = (t.xv - imageX * t.h) / (w * (outputHeight - 1));
                    const vy = (t.yv - imageY * t.h) / (w * (outputHeight - 1));
                    const nx = sampleCount(ux, uy);
                    const ny = sampleCount(vx, vy);
                    const dstIdx = (y * outputWidth + x) * 4;
                    let red = 0, green = 0, blue = 0, alpha = 0;
                    for (let j = 0; j < ny; j++) {
                        const dy = offset(j, ny, y, outputHeight);
                        for (let i = 0; i < nx; i++) {
                            const dx = offset(i, nx, x, outputWidth);
                            // At even reductions adjacent footprints must agree on half-pixel ties.
                            const sx = Math.round(imageX + dx * ux + dy * vx + edgeTolerance);
                            const sy = Math.round(imageY + dx * uy + dy * vy + edgeTolerance);
                            const srcX = Math.max(0, Math.min(sx, srcCanvas.width - 1));
                            const srcY = Math.max(0, Math.min(sy, srcCanvas.height - 1));
                            const k = (srcY * srcCanvas.width + srcX) * 4;
                            const opacity = srcData.data[k + 3];
                            red += srcData.data[k] * opacity;
                            green += srcData.data[k + 1] * opacity;
                            blue += srcData.data[k + 2] * opacity;
                            alpha += opacity;
                        }
                    }
                    if (alpha) {
                        dstData.data[dstIdx] = red / alpha;
                        dstData.data[dstIdx + 1] = green / alpha;
                        dstData.data[dstIdx + 2] = blue / alpha;
                        dstData.data[dstIdx + 3] = alpha / (nx * ny);
                    }
                }
            }
        }
        
        ctx.putImageData(dstData, 0, 0);
        canvas.hidden = false;
        document.getElementById('downloadBtn').style.display = 'flex';
    }
    
    downloadResult() {
        const canvas = document.getElementById('rectifiedCanvas');
        const link = document.createElement('a');
        link.download = 'rectified_document.png';
        link.href = canvas.toDataURL('image/png');
        link.click();
    }
}

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    window.scanner = new DocumentScanner();
});
