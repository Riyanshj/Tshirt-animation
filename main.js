import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// --- Global Variables ---
let scene, camera, renderer, orbitControls;
let shirtModel, sharedShirtMaterial;
const shirtMeshes = [];
let textureCanvas, textureCtx, canvasTexture;
const designs2D = [];

// --- Animation & Export Variables ---
let isRotating = false;
let rotationSpeed = 0.01;
let mediaRecorder;
let recordedChunks = [];
let isRecording = false;

// --- UI Element References ---
const colorPicker = document.getElementById('color-picker');
const bgColorPicker = document.getElementById('bg-color-picker');
const transparentBgCheckbox = document.getElementById('transparent-bg-checkbox');
const uploadInput = document.getElementById('upload-design-input');
const uploadButtonLabel = document.getElementById('btn-upload-label');
const stencilContainer = document.getElementById('stencil-container');
const resetDesignsBtn = document.getElementById('reset-designs-btn');

// New UI elements for this version
const toggleRotationBtn = document.getElementById('toggle-rotation-btn');
const speedSlider = document.getElementById('speed-slider');
const exportVideoBtn = document.getElementById('export-video-btn');
const exportPngBtn = document.getElementById('btn-export-png');

// --- INITIALIZATION ---
init();

function init() {
    // --- Basic Scene Setup ---
    scene = new THREE.Scene();
    
    camera = new THREE.PerspectiveCamera(
        75,
        window.innerWidth / window.innerHeight,
        0.1,
        1000
    );

    const canvas = document.querySelector('#c');
    renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        preserveDrawingBuffer: true,
        alpha: true // Enable alpha channel for transparency
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);

    // CRITICAL: Use modern Three.js color space settings
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    
    // Enable transparent rendering
    renderer.setClearColor(0x000000, 0); // Transparent clear color

    // --- Lighting ---
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(5, 5, 5);
    scene.add(directionalLight);

    orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;

    // --- Texture Canvas Setup ---
    textureCanvas = document.createElement('canvas');
    textureCanvas.width = 4096; // Increased from 2048 for better quality
    textureCanvas.height = 4096; // Increased from 2048 for better quality
    textureCtx = textureCanvas.getContext('2d');
    
    // CRITICAL: Proper canvas texture setup for natural colors
    canvasTexture = new THREE.CanvasTexture(textureCanvas);
    canvasTexture.flipY = false;
    canvasTexture.colorSpace = THREE.SRGBColorSpace; // This is the key fix
    canvasTexture.minFilter = THREE.LinearFilter;
    canvasTexture.magFilter = THREE.LinearFilter;

    // --- Load 3D Model ---
    const loader = new GLTFLoader();
    
    // Try to load the GLTF model, but provide fallback
    loader.load(
        '/models/shirt.glb',
        // Success callback
        (gltf) => {
            shirtModel = gltf.scene;

            const box = new THREE.Box3().setFromObject(shirtModel);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());

            orbitControls.target.copy(center);

            const maxDim = Math.max(size.x, size.y, size.z);
            const fov = camera.fov * (Math.PI / 180);
            let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2));
            cameraZ *= 1.5;
            camera.position.set(center.x, center.y, center.z + cameraZ);
            orbitControls.update();
            camera.updateProjectionMatrix();

            // CRITICAL: Material setup for natural image colors
            sharedShirtMaterial = new THREE.MeshStandardMaterial({
                // NO base color - let the texture show its natural colors
                map: canvasTexture,
                metalness: 0.0,
                roughness: 0.6,
                side: THREE.DoubleSide
            });

            // Assign material to model meshes
            shirtModel.traverse((child) => {
                if (child.isMesh) {
                    shirtMeshes.push(child);
                    child.material = sharedShirtMaterial;
                }
            });

            scene.add(shirtModel);
            updateTexture();
        },
        // Progress callback
        (progress) => {
            console.log('Loading progress:', (progress.loaded / progress.total * 100) + '%');
        },
        // Error callback - create fallback geometry
        (error) => {
            console.log('GLTF model not found, using fallback geometry:', error);
            createFallbackModel();
        }
    );
    
    // Fallback function to create a simple t-shirt shape
    function createFallbackModel() {
        // Create a simple t-shirt-like shape using basic geometries
        const group = new THREE.Group();
        
        // Main body (torso)
        const bodyGeometry = new THREE.BoxGeometry(2, 2.5, 0.3);
        const bodyMaterial = new THREE.MeshStandardMaterial({
            map: canvasTexture,
            metalness: 0.0,
            roughness: 0.6,
            side: THREE.DoubleSide
        });
        const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
        group.add(body);
        
        // Left sleeve
        const sleeveGeometry = new THREE.CylinderGeometry(0.3, 0.4, 1, 8);
        const leftSleeve = new THREE.Mesh(sleeveGeometry, bodyMaterial);
        leftSleeve.position.set(-1.3, 0.7, 0);
        leftSleeve.rotation.z = Math.PI / 2;
        group.add(leftSleeve);
        
        // Right sleeve
        const rightSleeve = new THREE.Mesh(sleeveGeometry, bodyMaterial);
        rightSleeve.position.set(1.3, 0.7, 0);
        rightSleeve.rotation.z = -Math.PI / 2;
        group.add(rightSleeve);
        
        // Collar
        const collarGeometry = new THREE.CylinderGeometry(0.6, 0.7, 0.2, 8);
        const collar = new THREE.Mesh(collarGeometry, bodyMaterial);
        collar.position.set(0, 1.4, 0);
        group.add(collar);
        
        shirtModel = group;
        sharedShirtMaterial = bodyMaterial;
        
        // Add to meshes array for material assignment
        group.traverse((child) => {
            if (child.isMesh) {
                shirtMeshes.push(child);
            }
        });
        
        // Position camera
        camera.position.set(0, 0, 5);
        orbitControls.target.set(0, 0, 0);
        orbitControls.update();
        
        scene.add(shirtModel);
        updateTexture();
        
        console.log('Fallback t-shirt model created');
    }

    // Set initial background
    updateBackground();
    
    initUIControls();
    animate();
}

function updateBackground() {
    if (transparentBgCheckbox && transparentBgCheckbox.checked) {
        scene.background = null; // Transparent background
        renderer.setClearColor(0x000000, 0);
    } else {
        scene.background = new THREE.Color(bgColorPicker.value);
        renderer.setClearColor(bgColorPicker.value, 1);
    }
}

function initUIControls() {
    // Event Listeners for customization
    colorPicker.addEventListener('input', updateTexture);
    bgColorPicker.addEventListener('input', updateBackground);
    if (transparentBgCheckbox) {
        transparentBgCheckbox.addEventListener('change', updateBackground);
    }
    
    uploadButtonLabel.addEventListener('click', () => uploadInput.click());
    uploadInput.addEventListener('change', handleDesignUpload);
    resetDesignsBtn.addEventListener('click', resetDesigns);

    // PNG Export functionality
    if (exportPngBtn) {
        exportPngBtn.addEventListener('click', exportPNG);
    }

    // Listeners for new rotation and export controls
    toggleRotationBtn.addEventListener('click', () => {
        isRotating = !isRotating;
        toggleRotationBtn.textContent = isRotating
            ? 'Stop Rotation'
            : 'Start Rotation';
        orbitControls.autoRotate = isRotating;
        orbitControls.autoRotateSpeed = rotationSpeed * 100;
    });

    speedSlider.addEventListener('input', (e) => {
        rotationSpeed = parseFloat(e.target.value);
        orbitControls.autoRotateSpeed = rotationSpeed * 100;
    });

    exportVideoBtn.addEventListener('click', toggleRecording);

    // Accordion Logic
    document.querySelectorAll('.accordion-header').forEach((header) => {
        header.addEventListener('click', () => {
            header.classList.toggle('active');
            header.nextElementSibling.classList.toggle('active');
        });
    });

    // Interact.js Logic for stencil
    if (window.interact) {
        window.interact('.draggable-design')
            .draggable({
                listeners: { move: handleInteraction }
            })
            .resizable({
                edges: { top: true, left: true, bottom: true, right: true },
                listeners: { move: handleInteraction }
            });
    }

    function handleInteraction(event) {
        const target = event.target;
        let x = parseFloat(target.getAttribute('data-x')) || 0;
        let y = parseFloat(target.getAttribute('data-y')) || 0;

        if (event.type === 'dragmove') {
            x += event.dx;
            y += event.dy;
        }

        if (event.type === 'resizemove') {
            target.style.width = `${event.rect.width}px`;
            target.style.height = `${event.rect.height}px`;
            x += event.deltaRect.left;
            y += event.deltaRect.top;
        }

        target.style.transform = `translate(${x}px, ${y}px)`;
        target.setAttribute('data-x', x);
        target.setAttribute('data-y', y);
        updateTexture();
    }
}

function exportPNG() {
    // Store original background settings
    const originalBackground = scene.background;
    const originalClearColor = renderer.getClearColor(new THREE.Color());
    const originalClearAlpha = renderer.getClearAlpha();

    // Apply transparent background if checkbox is checked
    if (transparentBgCheckbox && transparentBgCheckbox.checked) {
        scene.background = null;
        renderer.setClearColor(0x000000, 0);
    }

    // Render one frame to ensure everything is up to date
    renderer.render(scene, camera);
    
    // Get the canvas data
    const canvas = renderer.domElement;
    const dataURL = canvas.toDataURL('image/png');
    
    // Create download link
    const link = document.createElement('a');
    link.download = (transparentBgCheckbox && transparentBgCheckbox.checked) ? 
        'tshirt-design-transparent.png' : 'tshirt-design.png';
    link.href = dataURL;
    link.click();

    // Restore original background settings
    scene.background = originalBackground;
    renderer.setClearColor(originalClearColor, originalClearAlpha);
}

function toggleRecording() {
    if (isRecording) {
        mediaRecorder.stop();
    } else {
        startRecording();
    }
}

// Optimized recording function to reduce stuttering
function startRecording() {
    isRecording = true;
    recordedChunks = [];
    exportVideoBtn.textContent = 'Stop Recording...';
    exportVideoBtn.style.backgroundColor = '#dc3545';

    // Store original settings
    const originalSize = {
        width: window.innerWidth,
        height: window.innerHeight
    };
    const originalBackground = scene.background;
    const originalClearColor = renderer.getClearColor(new THREE.Color());
    const originalClearAlpha = renderer.getClearAlpha();
    
    // Use more reasonable recording settings to avoid stuttering
    const recordingWidth = 1920;  // Reduced to 1080p for smoother recording
    const recordingHeight = 1080;
    
    renderer.setSize(recordingWidth, recordingHeight);
    camera.aspect = recordingWidth / recordingHeight;
    camera.updateProjectionMatrix();

    // Apply transparent background if checkbox is checked
    if (transparentBgCheckbox && transparentBgCheckbox.checked) {
        scene.background = null;
        renderer.setClearColor(0x000000, 0);
    }

    // Optimize renderer settings for recording
    const originalPixelRatio = renderer.getPixelRatio();
    renderer.setPixelRatio(1); // Reduce pixel ratio during recording for performance

    // More conservative stream settings
    const stream = renderer.domElement.captureStream(60); // Reduce to 30fps for stability
    
    // Optimized MediaRecorder settings
    const mediaRecorderOptions = {
        mimeType: 'video/webm; codecs=vp8', // Use VP8 - better performance than VP9
        videoBitsPerSecond: 8000000 // 8 Mbps - much lower for smooth recording
    };

    // Fallback if VP8 not supported
    if (!MediaRecorder.isTypeSupported(mediaRecorderOptions.mimeType)) {
        mediaRecorderOptions.mimeType = 'video/webm';
        console.log('Using fallback codec');
    }

    mediaRecorder = new MediaRecorder(stream, mediaRecorderOptions);

    // Simplified render loop - remove frame counting overhead
    let recordingAnimationId;
    
    function recordingRenderLoop() {
        if (!isRecording) return;
        
        // Only update controls if auto-rotate is enabled
        if (orbitControls.autoRotate) {
            orbitControls.update();
        }
        
        renderer.render(scene, camera);
        recordingAnimationId = requestAnimationFrame(recordingRenderLoop);
    }

    mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
            recordedChunks.push(event.data);
        }
    };

    mediaRecorder.onstop = () => {
        isRecording = false;
        exportVideoBtn.textContent = 'Export Video';
        exportVideoBtn.style.backgroundColor = '';
        
        // Stop recording loop
        if (recordingAnimationId) {
            cancelAnimationFrame(recordingAnimationId);
        }

        // Create download
        const blob = new Blob(recordedChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const filename = (transparentBgCheckbox && transparentBgCheckbox.checked) ? 
            `tshirt-recording-transparent-${Date.now()}.webm` :
            `tshirt-recording-${Date.now()}.webm`;
        a.download = filename;
        
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        // Restore original settings
        renderer.setSize(originalSize.width, originalSize.height);
        renderer.setPixelRatio(originalPixelRatio);
        camera.aspect = originalSize.width / originalSize.height;
        camera.updateProjectionMatrix();
        
        // Restore background settings
        scene.background = originalBackground;
        renderer.setClearColor(originalClearColor, originalClearAlpha);
        
        console.log('Recording completed and downloaded');
    };

    mediaRecorder.onerror = (event) => {
        console.error('Recording error:', event.error);
        isRecording = false;
        exportVideoBtn.textContent = 'Export Video';
        exportVideoBtn.style.backgroundColor = '';
        
        // Restore settings
        renderer.setSize(originalSize.width, originalSize.height);
        renderer.setPixelRatio(originalPixelRatio);
        camera.aspect = originalSize.width / originalSize.height;
        camera.updateProjectionMatrix();
        scene.background = originalBackground;
        renderer.setClearColor(originalClearColor, originalClearAlpha);
    };

    // Start with larger chunks to reduce encoding overhead
    mediaRecorder.start(1000); // Collect data every 1 second
    recordingRenderLoop();
    
    console.log(`Started recording (1080p 60fps${(transparentBgCheckbox && transparentBgCheckbox.checked) ? ' with transparency' : ''})`);
}

function handleDesignUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
            const designId = `design-${Date.now()}`;
            const maxDimension = 120;
            let initialWidth, initialHeight;
            if (img.naturalWidth > img.naturalHeight) {
                initialWidth = maxDimension;
                initialHeight =
                    maxDimension / (img.naturalWidth / img.naturalHeight);
            } else {
                initialHeight = maxDimension;
                initialWidth =
                    maxDimension * (img.naturalWidth / img.naturalHeight);
            }
            const designDiv = document.createElement('div');
            designDiv.id = designId;
            designDiv.className = 'draggable-design';
            designDiv.style.width = `${initialWidth}px`;
            designDiv.style.height = `${initialHeight}px`;
            const imgElement = document.createElement('img');
            imgElement.src = e.target.result;
            designDiv.appendChild(imgElement);
            stencilContainer.appendChild(designDiv);
            designs2D.push({ id: designId, image: img });
            updateTexture();
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
    uploadInput.value = '';
}

// FIXED: updateTexture function with corrected coordinate mapping
function updateTexture() {
    if (!textureCtx || !sharedShirtMaterial) return;

    // Clear canvas
    textureCtx.clearRect(0, 0, textureCanvas.width, textureCanvas.height);
    
    // Fill with shirt base color
    textureCtx.fillStyle = colorPicker.value;
    textureCtx.fillRect(0, 0, textureCanvas.width, textureCanvas.height);

    // Draw images with corrected coordinate mapping
    const stencilRect = stencilContainer.getBoundingClientRect();
    
    designs2D.forEach((design) => {
        const designElement = document.getElementById(design.id);
        if (!designElement) return;

        // Get the element's position and size
        const elementRect = designElement.getBoundingClientRect();
        const stencilContainerRect = stencilContainer.getBoundingClientRect();
        
        // Calculate position relative to stencil container
        const relativeX = elementRect.left - stencilContainerRect.left;
        const relativeY = elementRect.top - stencilContainerRect.top;
        const width = elementRect.width;
        const height = elementRect.height;

        // Convert to UV coordinates (0-1 range) based on stencil dimensions
        const uvX = relativeX / stencilRect.width;
        const uvY = relativeY / stencilRect.height;
        const uvWidth = width / stencilRect.width;
        const uvHeight = height / stencilRect.height;

        // Map UV coordinates directly to texture coordinates
        const textureX = uvX * textureCanvas.width;
        const textureY = uvY * textureCanvas.height;
        const textureWidth = uvWidth * textureCanvas.width;
        const textureHeight = uvHeight * textureCanvas.height;

        // Draw the image maintaining aspect ratio
        textureCtx.save();
        textureCtx.globalAlpha = 1.0;
        textureCtx.globalCompositeOperation = 'source-over';
        textureCtx.imageSmoothingEnabled = true;
        textureCtx.imageSmoothingQuality = 'high';
        
        // Draw image to exact position and size
        textureCtx.drawImage(
            design.image,
            0, 0, design.image.naturalWidth, design.image.naturalHeight, // Source rectangle
            textureX, textureY, textureWidth, textureHeight // Destination rectangle
        );
        
        textureCtx.restore();
    });

    // Force texture update
    canvasTexture.needsUpdate = true;
}

function resetDesigns() {
    stencilContainer.innerHTML = '';
    designs2D.length = 0;
    updateTexture();
}

function animate() {
    requestAnimationFrame(animate);

    if (isRotating && shirtModel && !orbitControls.autoRotate) {
        shirtModel.rotation.y += rotationSpeed;
    }

    orbitControls.update();
    renderer.render(scene, camera);
}

// Handle window resize
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// ===== KNITTED T-SHIRT ANIMATION CODE =====
// Add these variables to your existing global variables section

let originalVertices;
let clock = new THREE.Clock();
let currentKnitAnimation = 'none';
let knitAnimationSpeed = 1.0;
let knitAnimationIntensity = 0.5;
let isKnitAnimationPlaying = true;

// ===== KNITTED TEXTURE GENERATOR =====
function createKnitTexture(stitchSize = 16, color = '#ffffff') {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // Base knit pattern background
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 512, 512);

    // Create realistic knit stitch pattern
    for (let y = 0; y < canvas.height; y += stitchSize) {
        for (let x = 0; x < canvas.width; x += stitchSize) {
            const offset = (y / stitchSize) % 2 === 0 ? 0 : stitchSize / 2;
            const stitchX = (x + offset) % canvas.width;
            
            // Draw knit stitch loops
            ctx.strokeStyle = 'rgba(0,0,0,0.1)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(stitchX + stitchSize/2, y + stitchSize/2, stitchSize/3, stitchSize/4, 0, 0, Math.PI * 2);
            ctx.stroke();
            
            // Add interlocking pattern
            ctx.strokeStyle = 'rgba(0,0,0,0.05)';
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(stitchX + 2, y + stitchSize/2);
            ctx.lineTo(stitchX + stitchSize - 2, y + stitchSize/2);
            ctx.moveTo(stitchX + stitchSize/2, y + 2);
            ctx.lineTo(stitchX + stitchSize/2, y + stitchSize - 2);
            ctx.stroke();
            
            // Add yarn fiber texture
            for (let i = 0; i < 3; i++) {
                ctx.strokeStyle = `rgba(0,0,0,${0.02 + Math.random() * 0.03})`;
                ctx.lineWidth = 0.3;
                ctx.beginPath();
                const startX = stitchX + Math.random() * stitchSize;
                const startY = y + Math.random() * stitchSize;
                const endX = startX + (Math.random() - 0.5) * 4;
                const endY = startY + (Math.random() - 0.5) * 4;
                ctx.moveTo(startX, startY);
                ctx.lineTo(endX, endY);
                ctx.stroke();
            }
        }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(6, 8); // Adjust repeat for shirt size
    texture.colorSpace = THREE.SRGBColorSpace;
    
    return texture;
}

// ===== ENHANCE EXISTING SHIRT MATERIAL WITH KNIT PROPERTIES =====
function enhanceShirtMaterialWithKnit() {
    if (!sharedShirtMaterial) return;
    
    // Create knit texture
    const knitTexture = createKnitTexture();
    const knitNormalTexture = createKnitNormalTexture();
    
    // Update material properties for knitted fabric
    sharedShirtMaterial.normalMap = knitNormalTexture;
    sharedShirtMaterial.normalScale = new THREE.Vector2(0.3, 0.3);
    sharedShirtMaterial.roughness = 0.85; // Knitted fabric is quite rough
    sharedShirtMaterial.metalness = 0.05; // Very low metallic properties
    
    // Add subtle fiber detail
    if (sharedShirtMaterial.map) {
        // Blend knit texture with existing texture
        const blendedTexture = blendTextures(sharedShirtMaterial.map, knitTexture, 0.3);
        sharedShirtMaterial.map = blendedTexture;
    } else {
        sharedShirtMaterial.map = knitTexture;
    }
    
    sharedShirtMaterial.needsUpdate = true;
}

// ===== CREATE KNIT NORMAL MAP FOR SURFACE DETAIL =====
function createKnitNormalTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const imageData = ctx.createImageData(512, 512);
    
    for (let y = 0; y < 512; y++) {
        for (let x = 0; x < 512; x++) {
            const index = (y * 512 + x) * 4;
            
            // Create knit bump pattern
            const stitchX = x % 16;
            const stitchY = y % 16;
            const centerX = 8;
            const centerY = 8;
            
            const distFromCenter = Math.sqrt((stitchX - centerX) ** 2 + (stitchY - centerY) ** 2);
            const normalIntensity = Math.max(0, 1 - distFromCenter / 8);
            
            // Normal map values (RGB = XYZ normal)
            imageData.data[index] = 128 + normalIntensity * 20; // X
            imageData.data[index + 1] = 128 + normalIntensity * 20; // Y  
            imageData.data[index + 2] = 255 - normalIntensity * 30; // Z
            imageData.data[index + 3] = 255; // Alpha
        }
    }
    
    ctx.putImageData(imageData, 0, 0);
    
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(6, 8);
    
    return texture;
}

// ===== STORE ORIGINAL VERTICES FOR ANIMATION =====
function storeOriginalVertices() {
    if (!shirtModel) return;
    
    shirtModel.traverse((child) => {
        if (child.isMesh && child.geometry) {
            // Store original positions
            const geometry = child.geometry;
            if (geometry.attributes.position) {
                child.userData.originalVertices = geometry.attributes.position.array.slice();
            }
        }
    });
}

// ===== KNIT ANIMATION FUNCTIONS =====
function updateKnitAnimation() {
    if (!isKnitAnimationPlaying || currentKnitAnimation === 'none' || !shirtModel) return;

    const time = clock.getElapsedTime() * knitAnimationSpeed;

    shirtModel.traverse((child) => {
        if (child.isMesh && child.geometry && child.userData.originalVertices) {
            const geometry = child.geometry;
            const positions = geometry.attributes.position.array;
            const originalVertices = child.userData.originalVertices;

            // Reset to original positions
            for (let i = 0; i < originalVertices.length; i++) {
                positions[i] = originalVertices[i];
            }

            // Apply animation based on type
            switch (currentKnitAnimation) {
                case 'breathe':
                    applyBreatheAnimation(positions, time);
                    break;
                case 'wave':
                    applyWaveAnimation(positions, time);
                    break;
                case 'stretch':
                    applyStretchAnimation(positions, time);
                    break;
                case 'wind':
                    applyWindAnimation(positions, time);
                    break;
                case 'knit-grow':
                    applyKnitGrowAnimation(positions, time);
                    break;
            }

            geometry.attributes.position.needsUpdate = true;
            geometry.computeVertexNormals(); // Recalculate normals for proper lighting
        }
    });
}

// ===== INDIVIDUAL ANIMATION FUNCTIONS =====
function applyBreatheAnimation(positions, time) {
    const breatheScale = 1 + Math.sin(time * 0.8) * knitAnimationIntensity * 0.05;
    
    for (let i = 0; i < positions.length; i += 3) {
        positions[i] *= breatheScale;     // X
        positions[i + 1] *= breatheScale; // Y
        positions[i + 2] += Math.sin(time + positions[i] * 2) * knitAnimationIntensity * 0.02; // Z
    }
}

function applyWaveAnimation(positions, time) {
    for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i];
        const y = positions[i + 1];
        
        const waveX = Math.sin(time * 2 + y * 3) * knitAnimationIntensity * 0.08;
        const waveY = Math.cos(time * 1.5 + x * 2) * knitAnimationIntensity * 0.06;
        
        positions[i + 2] += waveX + waveY;
    }
}

function applyStretchAnimation(positions, time) {
    const stretchY = 1 + Math.sin(time) * knitAnimationIntensity * 0.15;
    const squashX = 1 / Math.sqrt(stretchY);
    
    for (let i = 0; i < positions.length; i += 3) {
        positions[i] *= squashX;
        positions[i + 1] *= stretchY;
    }
}

function applyWindAnimation(positions, time) {
    for (let i = 0; i < positions.length; i += 3) {
        const y = positions[i + 1];
        const windStrength = Math.max(0, y + 1) / 2; // Stronger at top
        
        const windX = Math.sin(time + y * 0.8) * windStrength * knitAnimationIntensity * 0.2;
        const windZ = Math.cos(time * 1.2 + y * 0.5) * windStrength * knitAnimationIntensity * 0.15;
        
        positions[i] += windX;
        positions[i + 2] += windZ;
    }
}

function applyKnitGrowAnimation(positions, time) {
    // Simulates knitting process - fabric "growing" from bottom to top
    const growthHeight = Math.sin(time * 0.5) * knitAnimationIntensity + knitAnimationIntensity;
    
    for (let i = 0; i < positions.length; i += 3) {
        const y = positions[i + 1];
        const growthFactor = Math.max(0, Math.min(1, (y + 2) / 4 - growthHeight));
        
        if (growthFactor < 1) {
            positions[i] *= growthFactor;
            positions[i + 1] *= growthFactor;
            positions[i + 2] += (1 - growthFactor) * 0.5;
        }
    }
}

// ===== CONTROL FUNCTIONS =====
function startKnitAnimation(animationType) {
    currentKnitAnimation = animationType;
    isKnitAnimationPlaying = true;
    
    // Store original vertices if not already done
    if (shirtModel) {
        storeOriginalVertices();
    }
}

function stopKnitAnimation() {
    currentKnitAnimation = 'none';
    isKnitAnimationPlaying = false;
    
    // Reset to original positions
    if (shirtModel) {
        shirtModel.traverse((child) => {
            if (child.isMesh && child.geometry && child.userData.originalVertices) {
                const geometry = child.geometry;
                const positions = geometry.attributes.position.array;
                const originalVertices = child.userData.originalVertices;
                
                for (let i = 0; i < originalVertices.length; i++) {
                    positions[i] = originalVertices[i];
                }
                
                geometry.attributes.position.needsUpdate = true;
                geometry.computeVertexNormals();
            }
        });
    }
}

function setKnitAnimationSpeed(speed) {
    knitAnimationSpeed = Math.max(0.1, Math.min(3.0, speed));
}

function setKnitAnimationIntensity(intensity) {
    knitAnimationIntensity = Math.max(0, Math.min(2.0, intensity));
}

// ===== INTEGRATION FUNCTIONS =====
// Call this in your existing init() function after loading the model
function initKnittedEffects() {
    enhanceShirtMaterialWithKnit();
    storeOriginalVertices();
}

// Add this to your existing animate() function
function addKnitAnimationToMainLoop() {
    // Add this line to your existing animate() function:
    updateKnitAnimation();
}

function exportGLB() {
    if (!shirtModel) {
        alert("Model not loaded yet!");
        return;
    }

    // Ensure texture is updated before export
    updateTexture();

    const exporter = new GLTFExporter();

    exporter.parse(
        shirtModel,
        (result) => {
            // Convert to Blob
            let output;
            if (result instanceof ArrayBuffer) {
                output = result;
            } else {
                output = JSON.stringify(result, null, 2);
            }

            const blob = new Blob([output], { type: 'model/gltf-binary' });
            const url = URL.createObjectURL(blob);

            const link = document.createElement('a');
            link.href = url;
            link.download = 'tshirt.glb';
            link.click();

            URL.revokeObjectURL(url);
        },
        (error) => {
            console.error("Error exporting GLB:", error);
        },
        { binary: true } // Export as .glb
    );
}

const exportGlbBtn = document.getElementById('btn-export-glb');
if (exportGlbBtn) {
    exportGlbBtn.addEventListener('click', exportGLB);
}


// ===== EXAMPLE USAGE =====
/*
// Add these to your UI controls:

// Start different animations
startKnitAnimation('breathe');  // Gentle breathing effect
startKnitAnimation('wave');     // Wave motion
startKnitAnimation('stretch');  // Stretch and squash
startKnitAnimation('wind');     // Wind blowing effect  
startKnitAnimation('knit-grow'); // Knitting growth simulation

// Control animation
setKnitAnimationSpeed(1.5);     // 1.5x speed
setKnitAnimationIntensity(0.8); // 80% intensity
stopKnitAnimation();            // Stop and reset

// In your existing init() function, add:
initKnittedEffects();

// In your existing animate() function, add:
updateKnitAnimation();
*/

