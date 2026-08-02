/*==================================================
    PROJECT BAHANDI - 3D ENGINE & LOGIC
==================================================*/

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { LANDMARK_DATA } from "./landmarkinfo.js";

/*==================================================
    CAMERA & ZOOM CONFIGURATION (ADJUSTABLE VARIABLES)
==================================================*/
const CAMERA_LIMITS = {
    // Intro Camera Settings
    introMinDistance: 50,
    introMaxDistance: 250,
    
    // Focused Landmark Camera Settings
    landmarkMinDistance: 2,
    landmarkMaxDistance: 80,
    
    // Toggle whether mouse wheel / pinch zoom is enabled during Intro
    enableZoomOnIntro: false 
};

const CONFIG = {
    modelPath: "assets/models/molo_district.glb",
    background: 0x080f1e,
    transitionDuration: 1.8
};

let scene, camera, renderer, controls, loader, model;
let currentLandmarkKey = "Intro";

const tempVecWorld = new THREE.Vector3();
const tempVecScreen = new THREE.Vector3();

let isAnimating = false;
let animationStartTime = 0;
const startCamPos = new THREE.Vector3();
const startTargetPos = new THREE.Vector3();
const endCamPos = new THREE.Vector3();
const endTargetPos = new THREE.Vector3();

// 9 Landmarks + Intro View
const LANDMARKS = {
    Intro: { camera: null, target: null },
    Church: { camera: null, target: null, label: null },
    Mansion: { camera: null, target: null, label: null },
    Plaza: { camera: null, target: null, label: null },
    Market: { camera: null, target: null, label: null },
    Entrance: { camera: null, target: null, label: null },
    Camina: { camera: null, target: null, label: null },
    Don: { camera: null, target: null, label: null },
    Rosenda: { camera: null, target: null, label: null },
    Dominican: { camera: null, target: null, label: null }
};

// UI Elements
const loadingScreen = document.getElementById("loadingScreen");
const loadingText = document.getElementById("loadingProgressText");
const labelContainer = document.getElementById("labelContainer");
const landmarkMenu = document.getElementById("landmarkMenu");
const searchInput = document.getElementById("landmarkSearch");
const filterPanel = document.getElementById("filterPanel");
const filterToggleBtn = document.getElementById("filterToggleBtn");
const categorySelect = document.getElementById("category-select");
const applyFilterBtn = document.getElementById("applyFilterBtn");
const viewerContainer = document.getElementById("viewerContainer");

// Drawer UI
const infoDrawer = document.getElementById("infoDrawer");
const drawerImage = document.getElementById("drawerImage");
const drawerBadge = document.getElementById("drawerBadge");
const drawerTitle = document.getElementById("drawerTitle");
const drawerSubtitle = document.getElementById("drawerSubtitle");
const drawerDescription = document.getElementById("drawerDescription");
const drawerTagsContainer = document.getElementById("drawerTagsContainer");
const drawerStatus = document.getElementById("drawerStatus");
const drawerSignificance = document.getElementById("drawerSignificance");
const detailsBox = document.getElementById("detailsBox");
const open360Btn = document.getElementById("open360Btn");

// Panorama UI
const panoramaModal = document.getElementById("panoramaModal");
const panoramaFrame = document.getElementById("panoramaFrame");
const panoramaTitle = document.getElementById("panoramaTitle");

function init() {
    createScene();
    createCamera();
    createRenderer();
    createControls();
    createLights();

    loader = new GLTFLoader();
    loadModel();

    renderSidebarList();
    setupEventListeners();
}

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.background);
}

function createCamera() {
    const width = viewerContainer.clientWidth;
    const height = viewerContainer.clientHeight;
    camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, 60, 120);
}

function createRenderer() {
    const canvas = document.getElementById("viewerCanvas");
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    onWindowResize();
}

function createControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    
    // Apply initial intro camera limits
    applyCameraLimits("Intro");
}

function applyCameraLimits(key) {
    if (key === "Intro") {
        controls.minDistance = CAMERA_LIMITS.introMinDistance;
        controls.maxDistance = CAMERA_LIMITS.introMaxDistance;
        controls.enableZoom = CAMERA_LIMITS.enableZoomOnIntro; // Disable zoom on Intro
    } else {
        controls.minDistance = CAMERA_LIMITS.landmarkMinDistance;
        controls.maxDistance = CAMERA_LIMITS.landmarkMaxDistance;
        controls.enableZoom = true; // Always enable zoom when focused on a landmark
    }
}

function createLights() {
    scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
    dirLight.position.set(40, 80, 40);
    scene.add(dirLight);
}

function loadModel() {
    loader.load(
        CONFIG.modelPath,
        (gltf) => {
            model = gltf.scene;
            scene.add(model);

            parseBlenderNodes(model);
            create3DLabels();

            loadingScreen.classList.add("hidden");
            setTimeout(() => { loadingScreen.style.display = "none"; }, 500);

            focusLandmark("Intro", true);
            animate();
        },
        (xhr) => {
            if (xhr.lengthComputable && xhr.total > 0) {
                const percent = Math.round((xhr.loaded / xhr.total) * 100);
                if (loadingText) loadingText.textContent = `Loading 3D Scene... ${percent}%`;
            }
        },
        (error) => {
            console.error("GLB Load Error:", error);
            if (loadingText) loadingText.textContent = "Error loading model.";
        }
    );
}

function parseBlenderNodes(gltfScene) {
    Object.keys(LANDMARKS).forEach((key) => {
        LANDMARKS[key].camera = gltfScene.getObjectByName(`CAMERA_${key}`) || gltfScene.getObjectByName(`CAEMRA_${key}`);
        LANDMARKS[key].target = gltfScene.getObjectByName(`TARGET_${key}`);
        LANDMARKS[key].label = gltfScene.getObjectByName(`LABEL_${key}`);
    });
}

function focusLandmark(key, instant = false) {
    const node = LANDMARKS[key];
    if (!node || !node.camera || !node.target) return;

    currentLandmarkKey = key;
    applyCameraLimits(key);

    // Get exact Blender target & camera positions
    node.camera.getWorldPosition(endCamPos);
    node.target.getWorldPosition(endTargetPos); // Restored to TARGET_Intro

    if (key === "Intro") {
        // Calculate direction vector pointing from Intro Camera -> Intro Target
        const direction = new THREE.Vector3().subVectors(endTargetPos, endCamPos).normalize();
        
        // Push camera forward along its look direction (adjust 30 as needed)
        const forwardDistance = 30; 
        endCamPos.addScaledVector(direction, forwardDistance);
    }

    if (instant) {
        camera.position.copy(endCamPos);
        controls.target.copy(endTargetPos); // Locks onto TARGET_Intro
        controls.update();
        return;
    }

    startCamPos.copy(camera.position);
    startTargetPos.copy(controls.target);

    animationStartTime = performance.now();
    isAnimating = true;
    controls.enabled = false;
}

function updateTransition() {
    if (!isAnimating) return;

    const elapsedTime = (performance.now() - animationStartTime) / 1000;
    let t = Math.min(1, elapsedTime / CONFIG.transitionDuration);
    const easeT = t * t * (3 - 2 * t);

    camera.position.lerpVectors(startCamPos, endCamPos, easeT);
    controls.target.lerpVectors(startTargetPos, endTargetPos, easeT);
    controls.update();

    if (t >= 1) {
        isAnimating = false;
        controls.enabled = true;
    }
}

function renderSidebarList(filterCategory = "all", searchQuery = "") {
    landmarkMenu.innerHTML = "";

    Object.values(LANDMARK_DATA).forEach((item) => {
        const matchesCategory = filterCategory === "all" || item.category === filterCategory;
        const matchesSearch = item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                              item.subtitle.toLowerCase().includes(searchQuery.toLowerCase());

        if (!matchesCategory || !matchesSearch) return;

        const card = document.createElement("div");
        card.className = "landmark-card";
        card.innerHTML = `
            <img class="landmark-thumb" src="${item.image}" alt="${item.title}">
            <div class="landmark-badge">${item.id}</div>
            <div class="landmark-info">
                <h4>${item.title}</h4>
                <span>${item.subtitle}</span>
            </div>
        `;

        card.addEventListener("click", () => selectLandmark(item.key));
        landmarkMenu.appendChild(card);
    });
}

function selectLandmark(key) {
    focusLandmark(key);
    openInfoDrawer(key);
}

function openInfoDrawer(key) {
    const data = LANDMARK_DATA[key];
    if (!data) return;

    drawerImage.src = data.image;
    drawerBadge.textContent = data.id;
    drawerTitle.textContent = data.title;
    drawerSubtitle.textContent = data.subtitle;
    drawerDescription.textContent = data.description;
    drawerStatus.textContent = data.heritageStatus;
    drawerSignificance.textContent = data.significance;

    drawerTagsContainer.innerHTML = "";
    if (data.tags) {
        data.tags.forEach(tag => {
            const badge = document.createElement("span");
            badge.className = "tag-badge";
            badge.textContent = tag;
            drawerTagsContainer.appendChild(badge);
        });
    }

    if (data.panoramaUrl) {
        open360Btn.style.display = "block";
        open360Btn.onclick = () => showPanorama(data.title, data.panoramaUrl);
    } else {
        open360Btn.style.display = "none";
    }

    infoDrawer.classList.remove("drawer-closed");
    triggerLayoutResize();
}

function create3DLabels() {
    labelContainer.innerHTML = "";

    Object.keys(LANDMARKS).forEach((key) => {
        const data = LANDMARK_DATA[key];
        const node = LANDMARKS[key];
        if (!node || !node.label || !data) return;

        const div = document.createElement("div");
        div.className = "viewer-label";
        div.innerHTML = `<span class="label-num">${data.id}</span> <span>${data.title}</span>`;

        div.addEventListener("click", () => selectLandmark(key));

        labelContainer.appendChild(div);
        node.domElement = div;
    });
}

function update3DLabels() {
    const width = viewerContainer.clientWidth;
    const height = viewerContainer.clientHeight;

    Object.keys(LANDMARKS).forEach((key) => {
        const node = LANDMARKS[key];
        if (!node || !node.label || !node.domElement) return;

        node.label.getWorldPosition(tempVecWorld);
        tempVecScreen.copy(tempVecWorld).project(camera);

        if (tempVecScreen.z > 1) {
            node.domElement.style.opacity = "0";
            return;
        }

        const x = (tempVecScreen.x * 0.5 + 0.5) * width;
        const y = (-(tempVecScreen.y * 0.5) + 0.5) * height;

        node.domElement.style.transform = `translate(-50%, -50%) translate3d(${x}px, ${y}px, 0px)`;
        node.domElement.style.opacity = "1";
    });
}

function showPanorama(title, url) {
    panoramaTitle.textContent = `${title} - 360° View`;
    panoramaFrame.src = url;
    panoramaModal.classList.remove("hidden");
}

function onWindowResize() {
    const width = viewerContainer.clientWidth;
    const height = viewerContainer.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
}

function triggerLayoutResize() {
    let frames = 0;
    const interval = setInterval(() => {
        onWindowResize();
        frames++;
        if (frames > 20) clearInterval(interval);
    }, 15);
}

function setupEventListeners() {
    window.addEventListener("resize", onWindowResize);

    const landmarkPanel = document.getElementById("landmarkPanel");
    document.getElementById("sidebarToggleBtn").addEventListener("click", () => {
        landmarkPanel.classList.toggle("collapsed");
        triggerLayoutResize();
    });

    searchInput.addEventListener("input", (e) => {
        renderSidebarList(categorySelect.value, e.target.value);
    });

    filterToggleBtn.addEventListener("click", () => {
        filterPanel.classList.toggle("hidden");
    });

    applyFilterBtn.addEventListener("click", () => {
        renderSidebarList(categorySelect.value, searchInput.value);
    });

    // Zoom buttons respect zoom toggle state
    document.getElementById("zoomInBtn").addEventListener("click", () => {
        if (!controls.enableZoom) return;
        camera.position.addScaledVector(camera.getWorldDirection(new THREE.Vector3()), 8);
    });

    document.getElementById("zoomOutBtn").addEventListener("click", () => {
        if (!controls.enableZoom) return;
        camera.position.addScaledVector(camera.getWorldDirection(new THREE.Vector3()), -8);
    });

    document.getElementById("backButton").addEventListener("click", () => {
        focusLandmark("Intro");
        infoDrawer.classList.add("drawer-closed");
        triggerLayoutResize();
    });

    document.getElementById("drawerCloseBtn").addEventListener("click", () => {
        infoDrawer.classList.add("drawer-closed");
        triggerLayoutResize();
    });

    document.getElementById("detailsToggleBtn").addEventListener("click", () => {
        detailsBox.classList.toggle("hidden");
    });

    document.getElementById("closePanoramaBtn").addEventListener("click", () => {
        panoramaModal.classList.add("hidden");
        panoramaFrame.src = "";
    });
}

window.focusLandmark = selectLandmark;

function animate() {
    requestAnimationFrame(animate);
    updateTransition();
    controls.update();
    update3DLabels();
    renderer.render(scene, camera);
}

init();