import React, { useEffect, useRef, useState } from 'react';
import * as fabric from 'fabric';
import { PageLayout, Ad } from '../types';
import { Plus, Trash2, ZoomIn, ZoomOut, Maximize2, Move, AlertTriangle, Check, Layers, ChevronRight, HelpCircle, X, Settings } from 'lucide-react';

interface AdCanvasEditorProps {
  page: PageLayout;
  allAdsOnPage: Ad[];
  onAddAd: (ad: Omit<Ad, 'id' | 'createdAt' | 'updatedAt' | 'pageId' | 'projectId'>) => void;
  onUpdateAd: (adId: string, updates: Partial<Ad>) => void;
  onDeleteAd: (adId: string) => void;
  onUpdatePageSize: (width: number, height: number, comments?: string) => string | null;
  userRole: string;
  onClose?: () => void;
  onDeletePage?: () => void;
}

const CATEGORY_COLORS: Record<string, { main: string; light: string; border: string }> = {
  retail: { main: '#3b82f6', light: 'rgba(59, 130, 246, 0.08)', border: '#2563eb' },
  classified: { main: '#10b981', light: 'rgba(16, 185, 129, 0.08)', border: '#059669' },
  editorial: { main: '#f59e0b', light: 'rgba(245, 158, 11, 0.08)', border: '#d97706' },
  political: { main: '#f43f5e', light: 'rgba(244, 63, 94, 0.08)', border: '#e11d48' },
  finance: { main: '#6366f1', light: 'rgba(99, 102, 241, 0.08)', border: '#4f46e5' },
  special: { main: '#8b5cf6', light: 'rgba(139, 92, 246, 0.08)', border: '#7c3aed' }
};

export const AdCanvasEditor: React.FC<AdCanvasEditorProps> = ({
  page,
  allAdsOnPage,
  onAddAd,
  onUpdateAd,
  onDeleteAd,
  onUpdatePageSize,
  userRole,
  onClose,
  onDeletePage
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasElRef = useRef<HTMLCanvasElement>(null);
  const fabricCanvasRef = useRef<fabric.Canvas | null>(null);

  // Constants
  const BASE_DPI = 1.5; // Scale pixel ratio for 1mm density

  // Zooming & editor state
  const [zoom, setZoom] = useState<number>(1.0);
  const [selectedAdId, setSelectedAdId] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [spaceAllocationError, setSpaceAllocationError] = useState<{ width: number; height: number; pageNumber: number } | null>(null);
  const [isSnapEnabled, setIsSnapEnabled] = useState<boolean>(true);
  const [snapGridSize, setSnapGridSize] = useState<number>(3); // default to 3mm as requested
  const [isGapSnapEnabled, setIsGapSnapEnabled] = useState<boolean>(true); // default true for automatic 3mm gap snapping
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(true);
  const [isDeletePageConfirm, setIsDeletePageConfirm] = useState<boolean>(false);

  // Sidebar Page Properties local state
  const [sidebarPageWidth, setSidebarPageWidth] = useState<number>(page.width);
  const [sidebarPageHeight, setSidebarPageHeight] = useState<number>(page.height);
  const [sidebarPageComments, setSidebarPageComments] = useState<string>(page.comments || '');
  const [localPageError, setLocalPageError] = useState<string | null>(null);

  useEffect(() => {
    setSidebarPageWidth(page.width);
    setSidebarPageHeight(page.height);
    setSidebarPageComments(page.comments || '');
    setLocalPageError(null);
  }, [page]);

  const handleSaveSidebarPageSize = () => {
    setLocalPageError(null);
    const w = Math.round(Number(sidebarPageWidth));
    const h = Math.round(Number(sidebarPageHeight));
    
    if (isNaN(w) || w < 100 || w > 800) {
      setLocalPageError("Width must be between 100 and 800 mm.");
      return;
    }
    if (isNaN(h) || h < 100 || h > 1200) {
      setLocalPageError("Height must be between 100 and 1200 mm.");
      return;
    }

    const err = onUpdatePageSize(w, h, sidebarPageComments);
    if (err) {
      setLocalPageError(err);
    }
  };

  const lastLoadedIdRef = useRef<string | null>(null);

  // Right-click and custom Action States
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; adId: string } | null>(null);
  const [moveAdTarget, setMoveAdTarget] = useState<Ad | null>(null);
  const [newX, setNewX] = useState<number>(0);
  const [newY, setNewY] = useState<number>(0);

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!canvasElRef.current) return;
    const rect = canvasElRef.current.getBoundingClientRect();
    const dpiScale = BASE_DPI * zoom;

    const xPx = e.clientX - rect.left;
    const yPx = e.clientY - rect.top;

    const clickXMm = xPx / dpiScale;
    const clickYMm = yPx / dpiScale;

    // Find if click falls in any ad box on the active page
    const clickedAd = allAdsOnPage.find(ad => {
      return clickXMm >= ad.x && clickXMm <= (ad.x + ad.width) &&
             clickYMm >= ad.y && clickYMm <= (ad.y + ad.height);
    });

    if (clickedAd) {
      if (fabricCanvasRef.current) {
        const match = fabricCanvasRef.current.getObjects().find(obj => (obj as any).adId === clickedAd.id);
        if (match) {
          fabricCanvasRef.current.setActiveObject(match);
          fabricCanvasRef.current.renderAll();
        }
      }

      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        adId: clickedAd.id
      });
    } else {
      setContextMenu(null);
    }
  };

  // Sidebar interactive detail editor values
  const [adClient, setAdClient] = useState('');
  const [adRevenue, setAdRevenue] = useState(0);
  const [adWidth, setAdWidth] = useState(100);
  const [adHeight, setAdHeight] = useState(150);
  const [adCategory, setAdCategory] = useState<'retail' | 'classified' | 'editorial' | 'political' | 'finance' | 'special'>('retail');
  const [adNotes, setAdNotes] = useState('');

  // Auto-fit calculations
  const handleAutoFit = () => {
    if (!containerRef.current) return;
    const padding = 60;
    const parentW = containerRef.current.clientWidth - padding;
    const parentH = containerRef.current.clientHeight - padding;
    const scaleW = parentW / (page.width * BASE_DPI);
    const scaleH = parentH / (page.height * BASE_DPI);
    const bestScale = Math.min(Math.min(scaleW, scaleH), 2.0); // capped at 2x max
    setZoom(parseFloat(bestScale.toFixed(2)));
  };

  // Check ad collisions inside boundaries with standard 3mm buffer spacing
  const checkCollision = (
    targetId: string | null,
    x: number,
    y: number,
    width: number,
    height: number,
    spacingMm: number = 3
  ): { isColliding: boolean; reason?: string } => {
    // Boundary checks with tolerance
    if (x < -0.05 || y < -0.05 || x + width > page.width + 0.05 || y + height > page.height + 0.05) {
      return { isColliding: true, reason: "Ad bounds exceed physical page paper size limits!" };
    }

    // Overlap checks
    for (const ad of allAdsOnPage) {
      if (ad.id === targetId) continue;
      const collidesX = (x < ad.x + ad.width + spacingMm) && (x + width + spacingMm > ad.x);
      const collidesY = (y < ad.y + ad.height + spacingMm) && (y + height + spacingMm > ad.y);
      if (collidesX && collidesY) {
        return { isColliding: true, reason: `Overlap conflict with "${ad.client}" ad box (requires minimum 3mm margin)` };
      }
    }

    return { isColliding: false };
  };

  // Find a free workspace slot for new ad placements
  const findAvailableSpace = (width: number, height: number): { x: number; y: number } | null => {
    const step = 5;
    for (let y = 0; y <= page.height - height; y += step) {
      for (let x = 0; x <= page.width - width; x += step) {
        const { isColliding } = checkCollision(null, x, y, width, height, 3);
        if (!isColliding) return { x, y };
      }
    }
    return null;
  };

  // Find closest adjusted position for an ad box during resizing to handle any expansion direction safely
  const findAdjustedPositionForResize = (
    adId: string,
    origX: number,
    origY: number,
    newWidth: number,
    newHeight: number
  ): { x: number; y: number } | null => {
    // Check if the current placement already works (perfect scenario)
    const { isColliding: collidesCurrent } = checkCollision(adId, origX, origY, newWidth, newHeight, 3);
    if (!collidesCurrent) {
      return { x: origX, y: origY };
    }

    // Try scanning the page to find the nearest non-colliding coordinates
    let bestCoords: { x: number; y: number } | null = null;
    let minDistance = Infinity;

    // Scan the layout in 2mm increments to find the closest fit
    const searchStep = 2;
    for (let y = 0; y <= page.height - newHeight; y += searchStep) {
      for (let x = 0; x <= page.width - newWidth; x += searchStep) {
        const { isColliding } = checkCollision(adId, x, y, newWidth, newHeight, 3);
        if (!isColliding) {
          const dx = x - origX;
          const dy = y - origY;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < minDistance) {
            minDistance = dist;
            bestCoords = { x, y };
          }
        }
      }
    }
    return bestCoords;
  };

  // Snap position to match exact 3mm gaps next to existing other ads, plus alignments
  const snapToAdGapsAndEdges = (
    targetId: string | null,
    x: number,
    y: number,
    widthMm: number,
    heightMm: number,
    thresholdMm: number = 8
  ): { x: number; y: number } => {
    if (!isGapSnapEnabled) return { x, y };

    let bestX = x;
    let bestY = y;
    let minDiffX = thresholdMm;
    let minDiffY = thresholdMm;

    for (const ad of allAdsOnPage) {
      if (ad.id === targetId) continue;

      // 1. Vertical range overlaps -> Snap X to 3mm gap on left or right, or align left/right edges
      const vertOverlap = (y < ad.y + ad.height) && (y + heightMm > ad.y);
      if (vertOverlap) {
        // Gap to the right of ad: ad.x + ad.width + 3
        const gapRight = ad.x + ad.width + 3;
        if (Math.abs(x - gapRight) < minDiffX) {
          minDiffX = Math.abs(x - gapRight);
          bestX = gapRight;
        }

        // Gap to the left of ad: ad.x - widthMm - 3
        const gapLeft = ad.x - widthMm - 3;
        if (Math.abs(x - gapLeft) < minDiffX) {
          minDiffX = Math.abs(x - gapLeft);
          bestX = gapLeft;
        }

        // Align left edge: ad.x
        if (Math.abs(x - ad.x) < minDiffX) {
          minDiffX = Math.abs(x - ad.x);
          bestX = ad.x;
        }

        // Align right edge: ad.x + ad.width - widthMm
        const alignRight = ad.x + ad.width - widthMm;
        if (Math.abs(x - alignRight) < minDiffX) {
          minDiffX = Math.abs(x - alignRight);
          bestX = alignRight;
        }
      }

      // 2. Horizontal range overlaps -> Snap Y to 3mm gap above or below, or align top/bottom edges
      const horizOverlap = (x < ad.x + ad.width) && (x + widthMm > ad.x);
      if (horizOverlap) {
        // Gap below ad: ad.y + ad.height + 3
        const gapBelow = ad.y + ad.height + 3;
        if (Math.abs(y - gapBelow) < minDiffY) {
          minDiffY = Math.abs(y - gapBelow);
          bestY = gapBelow;
        }

        // Gap above ad: ad.y - heightMm - 3
        const gapAbove = ad.y - heightMm - 3;
        if (Math.abs(y - gapAbove) < minDiffY) {
          minDiffY = Math.abs(y - gapAbove);
          bestY = gapAbove;
        }

        // Align top edge: ad.y
        if (Math.abs(y - ad.y) < minDiffY) {
          minDiffY = Math.abs(y - ad.y);
          bestY = ad.y;
        }

        // Align bottom edge: ad.y + ad.height - heightMm
        const alignBottom = ad.y + ad.height - heightMm;
        if (Math.abs(y - alignBottom) < minDiffY) {
          minDiffY = Math.abs(y - alignBottom);
          bestY = alignBottom;
        }
      }
    }

    // Ensure we do not snap out of the paper boundaries
    bestX = Math.max(0, Math.min(page.width - widthMm, bestX));
    bestY = Math.max(0, Math.min(page.height - heightMm, bestY));

    // Check if the snaps cause collision (with minimum spacing of 3mm checks)
    // If it does, fall back gracefully to the original coordinate or single-dimensional snaps
    const { isColliding: fullCollides } = checkCollision(targetId, bestX, bestY, widthMm, heightMm, 3);
    if (fullCollides) {
      const { isColliding: xCollides } = checkCollision(targetId, bestX, y, widthMm, heightMm, 3);
      if (!xCollides) {
        return { x: bestX, y };
      }
      const { isColliding: yCollides } = checkCollision(targetId, x, bestY, widthMm, heightMm, 3);
      if (!yCollides) {
        return { x, y: bestY };
      }
      return { x, y };
    }

    return { x: bestX, y: bestY };
  };

  // Trigger add ad
  const handleTriggerAddAdBox = () => {
    const w = 100;
    const h = 150;
    const spaceOffset = findAvailableSpace(w, h);
    if (!spaceOffset) {
      setSpaceAllocationError({ width: w, height: h, pageNumber: page.pageNumber });
      return;
    }
    let { x, y } = spaceOffset;
    if (isGapSnapEnabled) {
      const snapped = snapToAdGapsAndEdges(null, x, y, w, h, 12);
      x = snapped.x;
      y = snapped.y;
    }
    onAddAd({
      client: "New Advertiser Co.",
      revenue: 25000,
      width: w,
      height: h,
      x: Math.round(x),
      y: Math.round(y),
      category: "retail",
      notes: "Sash ad slot reservation"
    });
    setWarningMessage(null);
  };

  // Load select state into sidebar form controllers
  useEffect(() => {
    if (selectedAdId) {
      if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
        setIsSidebarCollapsed(false);
      }
      const ad = allAdsOnPage.find(a => a.id === selectedAdId);
      if (ad) {
        const idChanged = lastLoadedIdRef.current !== selectedAdId;
        const isEditingInSidebar = document.activeElement && 
          (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') &&
          document.activeElement.closest('aside');

        if (idChanged || !isEditingInSidebar) {
          setAdClient(ad.client);
          setAdRevenue(ad.revenue);
          setAdWidth(ad.width);
          setAdHeight(ad.height);
          setAdCategory(ad.category);
          setAdNotes(ad.notes || '');
          lastLoadedIdRef.current = selectedAdId;
        }
      } else {
        setSelectedAdId(null);
        lastLoadedIdRef.current = null;
      }
    } else {
      lastLoadedIdRef.current = null;
    }
  }, [selectedAdId, allAdsOnPage]);

  // Update selected ad values from drawer panel
  const handleApplySidebarProperties = () => {
    if (!selectedAdId) return;

    const targetAd = allAdsOnPage.find(a => a.id === selectedAdId);
    if (!targetAd) return;

    // Verify dimension overlaps or auto-enlarge/shift to any space available
    let finalX = targetAd.x;
    let finalY = targetAd.y;
    const { isColliding } = checkCollision(selectedAdId, finalX, finalY, adWidth, adHeight, 3);
    if (isColliding) {
      const adjusted = findAdjustedPositionForResize(selectedAdId, targetAd.x, targetAd.y, adWidth, adHeight);
      if (adjusted) {
        finalX = adjusted.x;
        finalY = adjusted.y;
      } else {
        setSpaceAllocationError({ width: adWidth, height: adHeight, pageNumber: page.pageNumber });
        setWarningMessage(`No space available on page to enlarge this ad block to ${adWidth}x${adHeight}mm`);
        return;
      }
    }

    onUpdateAd(selectedAdId, {
      client: adClient,
      revenue: adRevenue,
      width: adWidth,
      height: adHeight,
      x: finalX,
      y: finalY,
      category: adCategory,
      notes: adNotes
    });
    setWarningMessage(null);
    setSelectedAdId(null);
  };

  // Setup Fabric board and synchronize with ads arrays
  useEffect(() => {
    if (!canvasElRef.current) return;

    const dpiScale = BASE_DPI * zoom;
    const canvasWidth = page.width * dpiScale;
    const canvasHeight = page.height * dpiScale;

    // Destroy old canvas if any
    if (fabricCanvasRef.current) {
      fabricCanvasRef.current.dispose();
    }

    const editorWorkspaceCanvas = new fabric.Canvas(canvasElRef.current, {
      width: canvasWidth,
      height: canvasHeight,
      backgroundColor: '#ffffff',
      selection: userRole !== 'viewer',
      hoverCursor: userRole === 'viewer' ? 'default' : 'move'
    });

    fabricCanvasRef.current = editorWorkspaceCanvas;

    // Draw Column Gridlines (8 grid lines representing newspaper guidelines)
    const colWidth = canvasWidth / 8;
    for (let i = 1; i < 8; i++) {
      const lineX = i * colWidth;
      const line = new fabric.Line([lineX, 0, lineX, canvasHeight], {
        stroke: '#f1f5f9',
        strokeWidth: 1,
        selectable: false,
        evented: false
      });
      // Add dashed grid array
      line.strokeDashArray = [5, 5];
      editorWorkspaceCanvas.add(line);
    }

    // Map ads list into Fabric rectangle nodes representation
    allAdsOnPage.forEach(ad => {
      const themeColors = CATEGORY_COLORS[ad.category] || CATEGORY_COLORS.retail;

      const adWidthPx = ad.width * dpiScale;
      const adHeightPx = ad.height * dpiScale;
      const adLeftPx = ad.x * dpiScale;
      const adTopPx = ad.y * dpiScale;

      const strokeWidthPx = 1 * dpiScale;
      const rectWidth = Math.max(1, adWidthPx - strokeWidthPx);
      const rectHeight = Math.max(1, adHeightPx - strokeWidthPx);

      const rect = new fabric.Rect({
        left: 0,
        top: 0,
        originX: 'center',
        originY: 'center',
        width: rectWidth,
        height: rectHeight,
        fill: themeColors.light,
        stroke: themeColors.main,
        strokeWidth: strokeWidthPx,
        rx: 3,
        ry: 3,
        selectable: false,
        evented: false
      });

      const maxTextWidth = Math.max(10, adWidthPx - 12);
      const hasRevenue = !!ad.revenue;

      // Show title text (horizontal center, vertically adjusted)
      const nameText = new fabric.Text(ad.client || '', {
        fontSize: 10,
        fontFamily: 'system-ui, sans-serif',
        fontWeight: 'bold',
        fill: '#1e293b',
        originX: 'center',
        originY: 'center',
        left: 0,
        top: hasRevenue ? -16 : -8,
        selectable: false,
        evented: false
      });
      if (nameText.width && nameText.width > maxTextWidth) {
        nameText.scaleToWidth(maxTextWidth);
      }

      // Dynamic dimension label (horizontal center, vertically adjusted)
      const dimLabel = new fabric.Text(`${ad.width} x ${ad.height} mm`, {
        fontSize: 9,
        fontFamily: 'monospace',
        fill: '#64748b',
        originX: 'center',
        originY: 'center',
        left: 0,
        top: hasRevenue ? 0 : 8,
        selectable: false,
        evented: false
      });
      if (dimLabel.width && dimLabel.width > maxTextWidth) {
        dimLabel.scaleToWidth(maxTextWidth);
      }

      const elements: fabric.Object[] = [rect, nameText, dimLabel];

      if (hasRevenue) {
        const revenueLabel = new fabric.Text(`₹${ad.revenue.toLocaleString()}`, {
          fontSize: 9,
          fontFamily: 'monospace',
          fontWeight: 'bold',
          fill: '#16a34a',
          originX: 'center',
          originY: 'center',
          left: 0,
          top: 16,
          selectable: false,
          evented: false
        });
        if (revenueLabel.width && revenueLabel.width > maxTextWidth) {
          revenueLabel.scaleToWidth(maxTextWidth);
        }
        elements.push(revenueLabel);
      }

      // Bundle design layout elements into a single responsive Fabric group
      const adGroup = new fabric.Group(elements, {
        left: adLeftPx,
        top: adTopPx,
        originX: 'left',
        originY: 'top',
        hasBorders: false,
        hasControls: false,
        lockRotation: true,
        selectable: userRole !== 'viewer'
      });

      // Bind private ID tracker metadata
      (adGroup as any).adId = ad.id;
      // Also store original coordinate boundaries for rollbacks
      (adGroup as any).origX = ad.x;
      (adGroup as any).origY = ad.y;
      (adGroup as any).origWidth = ad.width;
      (adGroup as any).origHeight = ad.height;

      // Disable scaling if buyer role access is Viewer
      if (userRole === 'viewer') {
        adGroup.selectable = false;
        adGroup.hasControls = false;
      }

      editorWorkspaceCanvas.add(adGroup);
    });

    // Restore active selection highlight if any
    if (selectedAdId) {
      const match = editorWorkspaceCanvas.getObjects().find(obj => (obj as any).adId === selectedAdId);
      if (match) {
        editorWorkspaceCanvas.setActiveObject(match);
        editorWorkspaceCanvas.renderAll();
      }
    }

    // Object Selection listeners (single clicks do not auto-open properties modal)
    editorWorkspaceCanvas.on('selection:created', (e) => {
      // Standard selection handle for canvas manipulation ONLY
    });

    editorWorkspaceCanvas.on('selection:updated', (e) => {
      // Standard selection handle for canvas manipulation ONLY
    });

    editorWorkspaceCanvas.on('selection:cleared', () => {
      setSelectedAdId(null);
    });

    // Custom double click/tap on empty background to add ad block, or on an ad box to modify it (for mobile & tab)
    // Plus "Touch Hold to move ad positions" support for mobile & tablet!
    let lastClickTime = 0;
    let holdTimer: any = null;
    let mouseDownX = 0;
    let mouseDownY = 0;

    editorWorkspaceCanvas.on('mouse:down', (options) => {
      const clickTime = Date.now();
      const isDoubleClick = (clickTime - lastClickTime < 300);
      lastClickTime = clickTime;

      // Calculate millimeter coordinate of the click/tap
      let xMm = 0;
      let yMm = 0;

      const scenePoint = (options as any).scenePoint;
      const pointerObj = (options as any).pointer;

      if (scenePoint) {
        xMm = scenePoint.x / dpiScale;
        yMm = scenePoint.y / dpiScale;
      } else if (pointerObj) {
        xMm = pointerObj.x / dpiScale;
        yMm = pointerObj.y / dpiScale;
      } else if (canvasElRef.current && options.e) {
        const rect = canvasElRef.current.getBoundingClientRect();
        const evt = options.e as any;
        const clientX = evt.clientX !== undefined ? evt.clientX : (evt.touches ? evt.touches[0]?.clientX : undefined);
        const clientY = evt.clientY !== undefined ? evt.clientY : (evt.touches ? evt.touches[0]?.clientY : undefined);
        if (clientX !== undefined && clientY !== undefined) {
          const xPx = clientX - rect.left;
          const yPx = clientY - rect.top;
          xMm = xPx / dpiScale;
          yMm = yPx / dpiScale;
        } else {
          xMm = page.width / 2;
          yMm = page.height / 2;
        }
      } else {
        xMm = page.width / 2;
        yMm = page.height / 2;
      }

      // Reset any active holdTimer
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }

      mouseDownX = xMm;
      mouseDownY = yMm;

      // Find if clicking or holding down falls in any ad box on the active page
      const clickedAd = allAdsOnPage.find(ad => {
        return xMm >= ad.x && xMm <= (ad.x + ad.width) &&
               yMm >= ad.y && yMm <= (ad.y + ad.height);
      });

      if (clickedAd && userRole !== 'viewer') {
        // Set a timer of 500ms for touch-hold gesture
        holdTimer = setTimeout(() => {
          setMoveAdTarget(clickedAd);
          setNewX(clickedAd.x);
          setNewY(clickedAd.y);
          setWarningMessage(`Touch-Hold: Opened manual nudge & move coordinate controller for ${clickedAd.client}`);

          // Give active highlight selection in FabricJS
          if (fabricCanvasRef.current) {
            const match = fabricCanvasRef.current.getObjects().find(obj => (obj as any).adId === clickedAd.id);
            if (match) {
              fabricCanvasRef.current.setActiveObject(match);
              fabricCanvasRef.current.renderAll();
            }
          }
          holdTimer = null;
        }, 500);
      }

      if (isDoubleClick) {
        // Cancel the holdTimer if they double-clicked instead of holding
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }

        // Check if double-click/touch lands on an active ad block
        const dClickedAd = allAdsOnPage.find(ad => {
          return xMm >= ad.x && xMm <= (ad.x + ad.width) &&
                 yMm >= ad.y && yMm <= (ad.y + ad.height);
        });

        if (dClickedAd) {
          // Double click/touch on an ad box: trigger the primary Ad Property Editor popup/drawer modal!
          setSelectedAdId(dClickedAd.id);

          if (fabricCanvasRef.current) {
            const match = fabricCanvasRef.current.getObjects().find(obj => (obj as any).adId === dClickedAd.id);
            if (match) {
              fabricCanvasRef.current.setActiveObject(match);
              fabricCanvasRef.current.renderAll();
            }
          }

          setWarningMessage(null);
        } else if (!options.target && userRole !== 'viewer') {
          // Default ad slot size to create is 80x80mm
          const defaultWidth = 80;
          const defaultHeight = 80;

          // Center on the double clicked/tapped pointer coordinate
          const targetX = Math.round(xMm - defaultWidth / 2);
          const targetY = Math.round(yMm - defaultHeight / 2);

          // Clamp coordinates within the page size boundary
          const finalX = Math.max(0, Math.min(page.width - defaultWidth, targetX));
          const finalY = Math.max(0, Math.min(page.height - defaultHeight, targetY));

          // Check if there is collision at this specific location, else default to searching space
          const { isColliding } = checkCollision(null, finalX, finalY, defaultWidth, defaultHeight, 3);
          let finalCoords = isColliding ? findAvailableSpace(defaultWidth, defaultHeight) : { x: finalX, y: finalY };

          if (!finalCoords) {
            setSpaceAllocationError({ width: defaultWidth, height: defaultHeight, pageNumber: page.pageNumber });
            return;
          }

          if (isGapSnapEnabled) {
            finalCoords = snapToAdGapsAndEdges(null, finalCoords.x, finalCoords.y, defaultWidth, defaultHeight, 15);
          }

          onAddAd({
            client: "New Advertiser Co.",
            revenue: 25000,
            width: defaultWidth,
            height: defaultHeight,
            x: Math.round(finalCoords.x),
            y: Math.round(finalCoords.y),
            category: "retail",
            notes: "Placed via double click/tap"
          });
          setWarningMessage(null);
        }
      }
    });

    // Cancel the hold action if the finger moves significantly
    editorWorkspaceCanvas.on('mouse:move', (options) => {
      if (holdTimer) {
        let xMm = 0;
        let yMm = 0;
        const scenePoint = (options as any).scenePoint;
        const pointerObj = (options as any).pointer;

        if (scenePoint) {
          xMm = scenePoint.x / dpiScale;
          yMm = scenePoint.y / dpiScale;
        } else if (pointerObj) {
          xMm = pointerObj.x / dpiScale;
          yMm = pointerObj.y / dpiScale;
        }

        const dist = Math.sqrt(Math.pow(xMm - mouseDownX, 2) + Math.pow(yMm - mouseDownY, 2));
        if (dist > 3) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
      }
    });

    // Cancel on finger/pointer release
    editorWorkspaceCanvas.on('mouse:up', () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
    });

    // Snap objects to grid alignment if allowed
    const snapToCoordinateGrid = (valpx: number): number => {
      if (!isSnapEnabled) return valpx;
      const snapStepMm = snapGridSize; // Snap to 3mm or 5mm grid as selected
      const snapStepPx = snapStepMm * dpiScale;
      return Math.round(valpx / snapStepPx) * snapStepPx;
    };

    // Listen to real-time coordinate changes ('object:moving' and 'object:scaling')
    editorWorkspaceCanvas.on('object:moving', (e) => {
      const obj = e.target;
      if (!obj || !(obj as any).adId) return;

      const rawLeft = obj.left || 0;
      const rawTop = obj.top || 0;

      const widthMm = (obj as any).origWidth; // Preserve standard metrics during moves
      const heightMm = (obj as any).origHeight;
      const maxLeftPx = (page.width - widthMm) * dpiScale;
      const maxTopPx = (page.height - heightMm) * dpiScale;

      let snappedLeft = snapToCoordinateGrid(rawLeft);
      let snappedTop = snapToCoordinateGrid(rawTop);

      let currentLeMm = snappedLeft / dpiScale;
      let currentToMm = snappedTop / dpiScale;

      const adId = (obj as any).adId;

      if (isGapSnapEnabled) {
        const snappedMm = snapToAdGapsAndEdges(adId, currentLeMm, currentToMm, widthMm, heightMm, 12);
        currentLeMm = snappedMm.x;
        currentToMm = snappedMm.y;
        snappedLeft = currentLeMm * dpiScale;
        snappedTop = currentToMm * dpiScale;
      }

      // Clamp coordinates to page boundaries so they can perfectly touch the edges
      if (snappedLeft < 0) {
        snappedLeft = 0;
      } else if (snappedLeft > maxLeftPx) {
        snappedLeft = maxLeftPx;
      }

      if (snappedTop < 0) {
        snappedTop = 0;
      } else if (snappedTop > maxTopPx) {
        snappedTop = maxTopPx;
      }

      obj.set({
        left: snappedLeft,
        top: snappedTop
      });

      // Recalculate millimeter equivalents for checks
      const finalLeMm = snappedLeft / dpiScale;
      const finalToMm = snappedTop / dpiScale;

      // Continuous overlapping checks
      const { isColliding, reason } = checkCollision(adId, finalLeMm, finalToMm, widthMm, heightMm, 3);
      if (isColliding) {
        setWarningMessage(reason || "Overlapping warning!");
        obj.set({
          shadow: new fabric.Shadow({ color: '#f43f5e', blur: 15, offsetX: 0, offsetY: 0 })
        });
      } else {
        setWarningMessage(null);
        obj.set({ shadow: null });
      }
    });

    editorWorkspaceCanvas.on('object:scaling', (e) => {
      const obj = e.target;
      if (!obj || !(obj as any).adId) return;

      const adId = (obj as any).adId;
      const rawLeft = obj.left || 0;
      const rawTop = obj.top || 0;

      const currentLeftMm = rawLeft / dpiScale;
      const currentTopMm = rawTop / dpiScale;

      const scaleX = obj.scaleX || 1;
      const scaleY = obj.scaleY || 1;
      const origWidthMm = (obj as any).origWidth;
      const origHeightMm = (obj as any).origHeight;

      const finalWidthMm = Math.max(15, origWidthMm * scaleX);
      const finalHeightMm = Math.max(15, origHeightMm * scaleY);

      // Continuous overlapping checks
      const { isColliding, reason } = checkCollision(adId, currentLeftMm, currentTopMm, finalWidthMm, finalHeightMm, 3);
      if (isColliding) {
        setWarningMessage(reason || "Overlapping warning!");
        obj.set({
          shadow: new fabric.Shadow({ color: '#f43f5e', blur: 15, offsetX: 0, offsetY: 0 })
        });
      } else {
        setWarningMessage(null);
        obj.set({ shadow: null });
      }
    });

    editorWorkspaceCanvas.on('object:modified', (e) => {
      const obj = e.target;
      if (!obj || !(obj as any).adId) return;

      const adId = (obj as any).adId;
      const rawLeft = obj.left || 0;
      const rawTop = obj.top || 0;

      // Perform sizing scale modifiers
      const scaleX = obj.scaleX || 1;
      const scaleY = obj.scaleY || 1;
      const origWidthMm = (obj as any).origWidth;
      const origHeightMm = (obj as any).origHeight;

      const finalWidthMm = Math.max(15, Math.round(origWidthMm * scaleX));
      const finalHeightMm = Math.max(15, Math.round(origHeightMm * scaleY));

      // Convert layout scale factors back to mm sizes and clamp to physical bounds
      const currentLeftMmRaw = Math.round(rawLeft / dpiScale);
      const currentTopMmRaw = Math.round(rawTop / dpiScale);
      const currentLeftMm = Math.max(0, Math.min(page.width - finalWidthMm, currentLeftMmRaw));
      const currentTopMm = Math.max(0, Math.min(page.height - finalHeightMm, currentTopMmRaw));

      let { isColliding, reason } = checkCollision(adId, currentLeftMm, currentTopMm, finalWidthMm, finalHeightMm, 3);
      let finalPlacedX = currentLeftMm;
      let finalPlacedY = currentTopMm;

      if (isColliding) {
        // Try finding adjusted space on the board for this resized unit
        const adjusted = findAdjustedPositionForResize(adId, currentLeftMm, currentTopMm, finalWidthMm, finalHeightMm);
        if (adjusted) {
          finalPlacedX = adjusted.x;
          finalPlacedY = adjusted.y;
          isColliding = false;
        }
      }

      if (isColliding) {
        // No space to accommodate this size, trigger nice error and restore original values
        setSpaceAllocationError({ width: finalWidthMm, height: finalHeightMm, pageNumber: page.pageNumber });
        setWarningMessage(`Move / Resize blocked: ${reason}. No space available.`);
        obj.set({
          left: (obj as any).origX * dpiScale,
          top: (obj as any).origY * dpiScale,
          scaleX: 1,
          scaleY: 1,
          shadow: null
        });
        obj.setCoords();
        editorWorkspaceCanvas.renderAll();
      } else {
        // Update positions database
        setWarningMessage(null);
        onUpdateAd(adId, {
          x: Math.round(finalPlacedX),
          y: Math.round(finalPlacedY),
          width: finalWidthMm,
          height: finalHeightMm
        });
      }
    });

    // Attach listener to native upper interaction canvas to capture browser-level right-clicks reliably
    const upperCanvasEl = editorWorkspaceCanvas.upperCanvasEl;
    const handleNativeContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      
      const rect = upperCanvasEl.getBoundingClientRect();
      const dpiScale = BASE_DPI * zoom;

      const xPx = e.clientX - rect.left;
      const yPx = e.clientY - rect.top;

      const clickXMm = xPx / dpiScale;
      const clickYMm = yPx / dpiScale;

      // Find if clicked coordinates fall into any page ad slot
      const clickedAd = allAdsOnPage.find(ad => {
        return clickXMm >= ad.x && clickXMm <= (ad.x + ad.width) &&
               clickYMm >= ad.y && clickYMm <= (ad.y + ad.height);
      });

      if (clickedAd) {
        const match = editorWorkspaceCanvas.getObjects().find(obj => (obj as any).adId === clickedAd.id);
        if (match) {
          editorWorkspaceCanvas.setActiveObject(match);
          editorWorkspaceCanvas.renderAll();
        }

        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          adId: clickedAd.id
        });
      } else {
        setContextMenu(null);
      }
    };

    if (upperCanvasEl) {
      upperCanvasEl.addEventListener('contextmenu', handleNativeContextMenu);
    }

    // Clean up
    return () => {
      if (upperCanvasEl) {
        upperCanvasEl.removeEventListener('contextmenu', handleNativeContextMenu);
      }
      editorWorkspaceCanvas.dispose();
    };
  }, [page, allAdsOnPage, zoom, isSnapEnabled, snapGridSize, isGapSnapEnabled]);

  // Initial Auto fit loader alignment
  useEffect(() => {
    setTimeout(() => {
      handleAutoFit();
    }, 150);
  }, [page]);

  // Keyboard shortcut listener to delete selected ad block
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (selectedAdId && userRole !== 'viewer') {
        const tag = document.activeElement?.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea') {
          return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          onDeleteAd(selectedAdId);
          setSelectedAdId(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedAdId, userRole, onDeleteAd]);

  return (
    <div className="flex-1 flex flex-col lg:flex-row h-full overflow-hidden w-full select-none">
      
      {/* Dynamic Popups & No-Space Overlays */}
      {spaceAllocationError && (
        <div id="no-space-modal" className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 transition-all animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-100 flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-full bg-rose-50 flex items-center justify-center text-rose-500 mb-4 shadow-sm border border-rose-100 animate-bounce">
              <span className="text-xl font-bold">⚠️</span>
            </div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">No Layout Space Available</h3>
            <p className="text-xs text-slate-500 mt-2 leading-relaxed">
              There is no available space on <strong className="text-slate-800">Page {spaceAllocationError.pageNumber}</strong> to accommodate an ad of size <strong className="text-slate-800 font-mono">{spaceAllocationError.width} x {spaceAllocationError.height} mm</strong> while respecting the strictly required <strong className="text-blue-600 font-mono">3mm safety buffer</strong>.
            </p>
            <p className="text-[11px] text-slate-400 mt-2 bg-slate-50 border border-slate-100/80 p-2 rounded-lg italic">
              Tip: You can drag, minimize existing ad blocks, or change the dimensions of other booked segments to free up workspace.
            </p>
            <button
              onClick={() => setSpaceAllocationError(null)}
              className="mt-5 w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl text-xs transition-colors shadow-md hover:shadow-lg cursor-pointer"
            >
              Acknowledge & Adjust
            </button>
          </div>
        </div>
      )}
      
      {/* Editorial viewport center column */}
      <div className="flex-1 flex flex-col bg-slate-100 overflow-hidden relative border-r border-slate-200">
        
        {/* Editor floating toolbar */}
        <div className="bg-white border-b border-slate-200 px-3.5 py-2.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 shadow-xs shrink-0 z-10 leading-none select-none">
          <div className="flex flex-wrap items-center gap-2">
            {/* Zoom slider/buttons block */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs shadow-xs">
              <button 
                onClick={() => setZoom(prev => Math.max(0.5, Number((prev - 0.1).toFixed(1))))}
                className="p-1 px-2.5 bg-white border border-slate-200 rounded font-bold hover:bg-slate-50 transition-colors cursor-pointer"
                title="Zoom Out"
              >
                -
              </button>
              <span className="font-mono text-[10px] w-10 text-center select-none font-bold text-slate-600">{Math.round(zoom * 100)}%</span>
              <button 
                onClick={() => setZoom(prev => Math.min(2.5, Number((prev + 0.1).toFixed(1))))}
                className="p-1 px-2.5 bg-white border border-slate-200 rounded font-bold hover:bg-slate-50 transition-colors cursor-pointer"
                title="Zoom In"
              >
                +
              </button>
              <button 
                onClick={handleAutoFit}
                className="p-1 px-2.5 bg-white border border-slate-200 rounded text-[10px] uppercase font-bold text-blue-600 hover:bg-slate-50 transition-colors cursor-pointer"
                title="Fit canvas to editor screen"
              >
                Fit
              </button>
            </div>

          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            {/* Snap Alignment controls */}
            <div className="flex items-center gap-1.5 border-r border-slate-200 pr-2.5 text-xs">
              <label className="flex items-center gap-1.5 text-slate-500 font-bold cursor-pointer select-none">
                <input 
                  type="checkbox" 
                  checked={isSnapEnabled} 
                  onChange={(e) => setIsSnapEnabled(e.target.checked)}
                  className="rounded border-slate-350 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer" 
                />
                <span className="text-slate-700 text-[11px] font-semibold">Snap Grid:</span>
              </label>
              <select
                value={snapGridSize}
                onChange={(e) => {
                  setSnapGridSize(Number(e.target.value));
                  setIsSnapEnabled(true);
                }}
                disabled={!isSnapEnabled}
                className="bg-slate-50 border border-slate-250 focus:border-blue-500 focus:outline-none rounded px-1.5 py-0.5 text-[11px] font-mono font-bold text-slate-700 cursor-pointer"
              >
                <option value={3}>3mm</option>
                <option value={5}>5mm</option>
              </select>
            </div>

            <label className="flex items-center gap-1.5 text-xs text-slate-500 font-bold cursor-pointer select-none">
              <input 
                type="checkbox" 
                checked={isGapSnapEnabled} 
                onChange={(e) => setIsGapSnapEnabled(e.target.checked)}
                className="rounded border-slate-350 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer" 
              />
              <span className="text-[10px] font-bold text-slate-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 flex items-center gap-1.5 shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-550 shadow-sm animate-pulse" />
                Auto-Gap
              </span>
            </label>

          </div>
        </div>

        {/* Floating live overlap collision banner */}
        {warningMessage && (
          <div className="bg-rose-600 text-white p-2.5 text-xs font-bold flex items-center justify-center gap-2 border-b border-rose-700 shadow-lg animate-pulse shrink-0">
            <AlertTriangle size={15} />
            <span>CRITICAL GAP COLLISION: {warningMessage}</span>
          </div>
        )}

        {/* Centered Fabric canvas paper drawing environment */}
        <div 
          ref={containerRef}
          className="flex-1 overflow-auto p-3 sm:p-8 flex items-start justify-center relative custom-scrollbar select-none"
        >
          <div onContextMenu={handleContextMenu} className="relative bg-white shadow-2xl border border-slate-300 select-none">
            
            {/* Top centimetre visual ruler markings */}
            <div 
              className="absolute left-0 right-0 bg-slate-50 border-b border-slate-200 flex items-center select-none"
              style={{ top: '-24px', height: '24px' }}
            >
              <div className="bg-slate-200 border-r border-slate-300 h-full w-[24px] shrink-0 text-[8px] font-bold text-slate-400 flex items-center justify-center select-none font-mono">mm</div>
              <div className="flex h-full w-full relative overflow-hidden select-none">
                {Array.from({ length: Math.ceil(page.width / 10) }).map((_, i) => (
                  <div 
                    key={i} 
                    className="absolute bottom-0 border-l border-slate-300 select-none font-mono text-[7px] text-slate-400 flex flex-col justify-between"
                    style={{ 
                      left: `${i * 10 * BASE_DPI * zoom}px`, 
                      height: i % 5 === 0 ? '14px' : '6px',
                      paddingLeft: '2px'
                    }}
                  >
                    {i % 5 === 0 && <span className="transform -translate-y-2 font-bold">{i * 10}</span>}
                  </div>
                ))}
              </div>
            </div>

            {/* Left side visual centimeter ruler marking nodes */}
            <div 
              className="absolute top-0 bottom-0 bg-slate-50 border-r border-slate-200 select-none font-mono text-[7px]"
              style={{ left: '-24px', width: '24px' }}
            >
              <div className="h-full w-full relative overflow-hidden select-none">
                {Array.from({ length: Math.ceil(page.height / 10) }).map((_, i) => (
                  <div 
                    key={i} 
                    className="absolute right-0 border-t border-slate-300 select-none flex justify-between pr-1"
                    style={{ 
                      top: `${i * 10 * BASE_DPI * zoom}px`, 
                      width: i % 5 === 0 ? '14px' : '6px'
                    }}
                  >
                    {i % 5 === 0 && <span className="transform -translate-x-1.5 -translate-y-1 font-bold">{i * 10}</span>}
                  </div>
                ))}
              </div>
            </div>

            <canvas ref={canvasElRef} className="border border-slate-150 select-none" />
          </div>
        </div>

        {/* Float Workspace Tools Panel - Exactly in the top right corner of the workspace viewport, styled as sleek, non-intrusive horizontal icons */}
        <div 
          onClick={(e) => e.stopPropagation()} 
          onMouseDown={(e) => e.stopPropagation()} 
          className="absolute top-16 right-4 z-[30] flex items-center gap-1.5 p-1.5 bg-white/95 backdrop-blur-md rounded-full border border-slate-200 shadow-lg select-none"
        >
          {/* Label for context */}
          <span className="text-[9px] uppercase font-bold tracking-wider text-slate-400 pl-3 pr-2 border-r border-slate-100 select-none">
            Page Tools
          </span>

          {/* ADD AD BLOCK */}
          {userRole !== 'viewer' && (
            <div className="relative group/tooltip">
              <button
                type="button"
                onClick={handleTriggerAddAdBox}
                className="w-8 h-8 flex items-center justify-center bg-blue-600 hover:bg-blue-700 text-white rounded-full shadow-sm hover:shadow transition-all active:scale-95 cursor-pointer"
                title="Add Ad Block"
              >
                <Plus size={14} />
              </button>
              <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2 py-1 bg-slate-900 border border-slate-800 text-white text-[9px] font-bold rounded shadow-md opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 whitespace-nowrap pointer-events-none uppercase tracking-wider z-50">
                Add Ad Block
              </div>
            </div>
          )}

          {/* PAGE SETTINGS & INSPECTOR */}
          <div className="relative group/tooltip">
            <button
              type="button"
              id="btn-page-settings-and-inspector"
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              className={`w-8 h-8 flex items-center justify-center rounded-full shadow-sm hover:shadow transition-all active:scale-95 cursor-pointer border ${
                !isSidebarCollapsed 
                  ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600' 
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
              title="Page Settings & Inspector"
            >
              <Settings size={14} className={!isSidebarCollapsed ? 'text-white' : 'text-slate-500'} />
            </button>
            <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2 py-1 bg-slate-900 border border-slate-800 text-white text-[9px] font-bold rounded shadow-md opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 whitespace-nowrap pointer-events-none uppercase tracking-wider z-50">
              Settings & Inspector
            </div>
          </div>

          {/* DELETE PAGE WITH CONFIRMATION INBOARD */}
          {userRole !== 'viewer' && (
            <div className="relative flex items-center">
              {isDeletePageConfirm ? (
                <div className="flex items-center gap-1.5 px-2 py-1 bg-rose-50 border border-rose-200 rounded-full shadow-sm animate-in zoom-in-95 duration-100">
                  <span className="text-[8px] font-extrabold text-rose-600 uppercase tracking-widest pl-1">Delete?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePage?.();
                      setIsDeletePageConfirm(false);
                    }}
                    className="px-2 py-0.5 text-[8px] font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-full uppercase cursor-pointer"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDeletePageConfirm(false)}
                    className="px-2 py-0.5 text-[8px] font-bold bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-full uppercase cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <div className="relative group/tooltip">
                  <button
                    type="button"
                    onClick={() => setIsDeletePageConfirm(true)}
                    className="w-8 h-8 flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-full shadow-sm hover:shadow transition-all active:scale-95 cursor-pointer"
                    title="Delete Page"
                  >
                    <Trash2 size={14} />
                  </button>
                  <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2 py-1 bg-slate-900 border border-slate-800 text-white text-[9px] font-bold rounded shadow-md opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 whitespace-nowrap pointer-events-none uppercase tracking-wider z-50">
                    Delete Page
                  </div>
                </div>
              )}
            </div>
          )}

          {/* separator visual spacing line */}
          <div className="w-px h-5 bg-slate-150 mx-1 select-none" />

          {/* CLOSE PAGE BUTTON */}
          <div className="relative group/tooltip">
            <button
              type="button"
              onClick={() => onClose?.()}
              className="w-8 h-8 flex items-center justify-center bg-rose-600 hover:bg-rose-700 text-white rounded-full shadow-sm hover:shadow transition-all active:scale-95 cursor-pointer"
              title="Close Page"
            >
              <X size={14} />
            </button>
            <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2 py-1 bg-slate-900 border border-slate-800 text-white text-[9px] font-bold rounded shadow-md opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-150 whitespace-nowrap pointer-events-none uppercase tracking-wider z-50">
              Close Page
            </div>
          </div>
        </div>

        {/* Simple layout instruction overlay tips */}
        <div className="hidden sm:flex absolute bottom-3 left-4 text-[10px] text-slate-400 font-mono bg-white/75 hover:bg-white border border-slate-200 p-2 rounded shadow-sm z-10 gap-1.5 items-center">
          <HelpCircle size={12} className="text-blue-500" />
          <span>Double-click/tap empty space to ADD, double-click/tap any ad box to MODIFY/DELETE (perfect for mobile & tablet!)</span>
        </div>
      </div>

      {/* Property drawer layout sidebar panel */}
      {selectedAdId && (
        <div 
          className="lg:hidden fixed inset-0 bg-slate-900/60 z-[140] animate-in fade-in duration-200"
          onClick={() => setSelectedAdId(null)}
        />
      )}
      {selectedAdId ? (
        <aside className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[92%] sm:w-[85%] max-w-md max-h-[85vh] bg-white rounded-xl z-[150] border border-slate-200 shadow-2xl animate-in zoom-in duration-150 flex flex-col p-5 overflow-y-auto lg:static lg:translate-x-0 lg:translate-y-0 lg:w-80 lg:max-h-none lg:bg-white lg:rounded-none lg:z-10 lg:border-t-0 lg:border-l lg:border-slate-250 lg:shadow-md lg:p-5 lg:overflow-y-auto shrink-0 transition-all">
          <div 
            className="border-b border-slate-200 pb-2 mb-2 lg:mb-4 flex items-center justify-between select-none"
          >
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-650 flex items-center gap-1.5">
              <Layers size={14} className="text-blue-500" />
              Ad Property Editor
            </h3>
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] font-mono bg-blue-100 text-blue-800 font-bold px-1.5 py-0.5 rounded">SELECTED</span>
              <button 
                type="button"
                onClick={() => setSelectedAdId(null)}
                className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                title="Close"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="space-y-4 flex-1 text-xs block">
            <div>
              <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">Advertiser Client *</label>
              <input 
                type="text" 
                value={adClient} 
                onChange={(e) => setAdClient(e.target.value)}
                disabled={userRole === 'viewer'}
                className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none rounded px-2.5 py-2 text-slate-800 font-semibold transition-colors" 
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">Billing Value / Revenue (₹)</label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-slate-400 font-mono font-bold select-none">₹</span>
                <input 
                  type="number" 
                  value={adRevenue} 
                  onChange={(e) => setAdRevenue(Number(e.target.value))}
                  disabled={userRole === 'viewer' || userRole === 'editor'}
                  className="w-full pl-6 bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:outline-none rounded px-2.5 py-2 font-mono transition-colors" 
                />
              </div>
              {userRole === 'editor' && <p className="text-[9px] text-slate-400 mt-0.5">Editor level: billing modifications restricted</p>}
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">Width (mm) *</label>
                <input 
                  type="number" 
                  value={adWidth} 
                  onChange={(e) => {
                    const val = e.target.value;
                    setAdWidth(val === '' ? '' as any : Number(val));
                  }}
                  onBlur={() => {
                    if (adWidth === '' || isNaN(adWidth)) {
                      setAdWidth(15);
                    } else {
                      setAdWidth(Math.min(page.width, Math.max(15, adWidth)));
                    }
                  }}
                  disabled={userRole === 'viewer'}
                  className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:outline-none rounded px-2.5 py-1.5 font-mono" 
                />
                <p className="text-[9px] text-slate-400 mt-1">Min 15 / Max {page.width}mm</p>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">Height (mm) *</label>
                <input 
                  type="number" 
                  value={adHeight} 
                  onChange={(e) => {
                    const val = e.target.value;
                    setAdHeight(val === '' ? '' as any : Number(val));
                  }}
                  onBlur={() => {
                    if (adHeight === '' || isNaN(adHeight)) {
                      setAdHeight(15);
                    } else {
                      setAdHeight(Math.min(page.height, Math.max(15, adHeight)));
                    }
                  }}
                  disabled={userRole === 'viewer'}
                  className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:outline-none rounded px-2.5 py-1.5 font-mono" 
                />
                <p className="text-[9px] text-slate-400 mt-1">Min 15 / Max {page.height}mm</p>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-2">Scheduling Category</label>
              <div className="grid grid-cols-2 gap-2">
                {Object.keys(CATEGORY_COLORS).map(cat => (
                  <button
                    key={cat}
                    onClick={() => setAdCategory(cat as any)}
                    disabled={userRole === 'viewer'}
                    style={{ borderColor: adCategory === cat ? CATEGORY_COLORS[cat].main : '' }}
                    className={`p-1.5 rounded border border-slate-200 text-left capitalize font-medium flex items-center gap-1.5 transition-all text-[10px] ${adCategory === cat ? 'bg-slate-50 ring-1 ring-blue-500' : 'hover:bg-slate-50'}`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: CATEGORY_COLORS[cat].main }} />
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">Space Constraints / Notes</label>
              <textarea 
                rows={3}
                value={adNotes} 
                onChange={(e) => setAdNotes(e.target.value)}
                disabled={userRole === 'viewer'}
                className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:outline-none rounded p-2 text-slate-800 text-[11px] leading-relaxed"
                placeholder="Mention specific position limits or copy requirements..." 
              />
            </div>

            {userRole !== 'viewer' && (
              <div className="pt-4 border-t border-slate-100 flex flex-col gap-2.5 mt-4">
                <button 
                  id="btn-apply-and-close"
                  onClick={handleApplySidebarProperties}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                >
                  <Check size={14} />
                  Apply & Close
                </button>
                
                <button 
                  onClick={() => {
                    onDeleteAd(selectedAdId);
                    setSelectedAdId(null);
                  }}
                  className="w-full bg-rose-50 hover:bg-rose-100/80 text-rose-600 font-semibold py-2 rounded flex items-center justify-center gap-1.5 border border-rose-200 transition-colors cursor-pointer"
                >
                  <Trash2 size={13} />
                  Delete Ad Block
                </button>
              </div>
            )}
          </div>
        </aside>
      ) : (
        <aside className={`bg-white flex flex-col shrink-0 lg:border-l border-slate-250 shadow-md z-10 transition-all duration-300 ${
          isSidebarCollapsed 
            ? 'w-full lg:w-0 h-0 lg:h-full overflow-hidden border-t-0 border-l-0 shadow-none' 
            : 'w-full lg:w-80 border-t lg:border-t-0 p-3.5 md:p-5 overflow-y-auto'
        }`}>
          {!isSidebarCollapsed && (
            <>
              <div className="border-b border-slate-200 pb-2 mb-2 lg:mb-4 flex items-center justify-between select-none">
                <h3 className="text-xs font-bold uppercase tracking-widest text-slate-650 flex items-center gap-1.5">
                  <Settings size={13} className="text-blue-500" />
                  Page Settings & Inspector
                </h3>
                <div className="flex items-center gap-1.5">
                  <span className="text-[9px] font-mono bg-slate-100 text-slate-500 font-bold px-1.5 py-0.5 rounded leading-none">PAGE {page.pageNumber}</span>
                  <button 
                    type="button"
                    onClick={() => setIsSidebarCollapsed(true)}
                    className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                    title="Collapse Settings & Inspector"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              <div className="space-y-4 flex-1 text-xs">
                <div className="space-y-1.5 p-3 bg-blue-50/40 rounded-lg border border-blue-100">
                  <h4 className="font-semibold text-slate-800 flex items-center gap-1">
                    <HelpCircle size={12} className="text-blue-500" />
                    Quick Tip:
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    <strong className="text-blue-600 font-semibold">Double click or double touch empty space</strong> to ADD an ad slot, or <strong className="text-blue-600 font-semibold">double click or double touch on any ad box</strong> to easily Resize, Move, or Remove it on mobile and tablets!
                  </p>
                </div>

                <div className="h-px bg-slate-150 my-2" />

                <div className="space-y-3.5">
                  <h4 className="text-[10px] font-mono uppercase font-bold text-slate-450 tracking-wider">Modify Page Physical Size</h4>
                  
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-mono uppercase font-medium text-slate-500 mb-1">Width (mm)</label>
                      <input 
                        type="number" 
                        min="100"
                        max="800"
                        value={sidebarPageWidth} 
                        onChange={(e) => setSidebarPageWidth(e.target.value === '' ? '' as any : Number(e.target.value))}
                        disabled={userRole === 'viewer'}
                        className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:outline-none rounded px-2.5 py-1.5 font-mono text-slate-800 font-semibold transition-colors" 
                      />
                      <p className="text-[9px] text-slate-400 mt-1">Min 100 / Max 800</p>
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono uppercase font-medium text-slate-500 mb-1">Height (mm)</label>
                      <input 
                        type="number" 
                        min="100"
                        max="1200"
                        value={sidebarPageHeight} 
                        onChange={(e) => setSidebarPageHeight(e.target.value === '' ? '' as any : Number(e.target.value))}
                        disabled={userRole === 'viewer'}
                        className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:outline-none rounded px-2.5 py-1.5 font-mono text-slate-800 font-semibold transition-colors" 
                      />
                      <p className="text-[9px] text-slate-400 mt-1">Min 100 / Max 1200</p>
                    </div>
                  </div>

                  {localPageError && (
                    <p className="text-[11px] text-rose-600 font-bold leading-normal">{localPageError}</p>
                  )}

                  {userRole !== 'viewer' && (
                    <button
                      type="button"
                      onClick={handleSaveSidebarPageSize}
                      className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 rounded flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                    >
                      <Check size={14} />
                      Update Page Size
                    </button>
                  )}
                </div>

                <div className="h-px bg-slate-150 my-2" />

                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">Page Editorial Instructions</label>
                  <textarea 
                    rows={4}
                    value={sidebarPageComments} 
                    onChange={(e) => setSidebarPageComments(e.target.value)}
                    disabled={userRole === 'viewer'}
                    className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 focus:outline-none rounded p-2 text-slate-800 text-[11px] leading-relaxed transition-colors"
                    placeholder="Mention page description or grid requirements..." 
                  />
                  {userRole !== 'viewer' && (
                    <button
                      type="button"
                      onClick={handleSaveSidebarPageSize}
                      className="mt-1.5 text-[10px] text-blue-600 font-semibold hover:underline cursor-pointer block"
                    >
                      Save description
                    </button>
                  )}
                </div>

                <div className="h-px bg-slate-150 my-2" />

                <div className="space-y-2">
                  <span className="block text-[10px] font-mono uppercase font-bold text-slate-450 tracking-wider">
                    Ad Boxes on Page ({allAdsOnPage.length})
                  </span>
                  
                  {allAdsOnPage.length === 0 ? (
                    <div className="p-3 bg-slate-50 rounded-lg text-center border border-dashed border-slate-200">
                      <p className="text-[10px] text-slate-400 font-medium">No ad boxes on this page.</p>
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {allAdsOnPage.map((ad) => (
                        <div 
                          key={ad.id}
                          className="p-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between hover:border-slate-300 transition-all gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAdId(ad.id);
                              if (fabricCanvasRef.current) {
                                const match = fabricCanvasRef.current.getObjects().find(obj => (obj as any).adId === ad.id);
                                if (match) {
                                  fabricCanvasRef.current.setActiveObject(match);
                                  fabricCanvasRef.current.renderAll();
                                }
                              }
                            }}
                            className="flex-1 text-left min-w-0 hover:text-blue-600 transition-colors cursor-pointer group"
                          >
                            <span className="block font-semibold truncate text-[11px] text-slate-700 group-hover:text-blue-600">
                              {ad.client || 'Untitled Block'}
                            </span>
                            <span className="block text-[9px] font-mono text-slate-400">
                              {ad.width} × {ad.height} mm (x: {ad.x}, y: {ad.y})
                            </span>
                          </button>

                          {userRole !== 'viewer' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteAd(ad.id);
                                if (selectedAdId === ad.id) {
                                  setSelectedAdId(null);
                                }
                              }}
                              className="w-6 h-6 flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-600 rounded transition-colors cursor-pointer shrink-0 border border-rose-100"
                              title="Delete Ad Box"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </aside>
      )}

      {/* Context Menu Overlay */}
      {contextMenu && (
        <>
          <div 
            className="fixed inset-0 z-[100]" 
            onClick={() => setContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu(null);
            }}
          />
          <div 
            className="fixed bg-white/95 backdrop-blur-sm shadow-2xl rounded-xl border border-slate-200 py-1.5 w-48 z-[101] animate-in fade-in duration-100 select-none"
            style={{ top: contextMenu.y, left: contextMenu.x }}
          >
            <div className="px-3.5 py-1 text-[9px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-100 mb-1">
              Ad Actions
            </div>

            <button
              onClick={() => {
                setSelectedAdId(contextMenu.adId);
                if (fabricCanvasRef.current) {
                  const match = fabricCanvasRef.current.getObjects().find(obj => (obj as any).adId === contextMenu.adId);
                  if (match) {
                    fabricCanvasRef.current.setActiveObject(match);
                    fabricCanvasRef.current.renderAll();
                  }
                }
                setContextMenu(null);
              }}
              className="w-full text-left px-3.5 py-2 text-xs text-slate-700 flex items-center gap-2 hover:bg-slate-100/75 transition-colors font-medium cursor-pointer"
            >
              <Settings size={13} className="text-emerald-500" />
              Edit Properties & Size
            </button>

            <button
              onClick={() => {
                const ad = allAdsOnPage.find(a => a.id === contextMenu.adId);
                if (ad) {
                  setMoveAdTarget(ad);
                  setNewX(ad.x);
                  setNewY(ad.y);
                }
                setContextMenu(null);
              }}
              disabled={userRole === 'viewer'}
              className="w-full text-left px-3.5 py-2 text-xs text-slate-700 flex items-center gap-2 hover:bg-slate-100/75 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium cursor-pointer"
            >
              <Move size={13} className="text-indigo-500" />
              Move Ad Block
            </button>

            <div className="h-px bg-slate-150 my-1" />

            <button
              onClick={() => {
                onDeleteAd(contextMenu.adId);
                setSelectedAdId(null);
                setContextMenu(null);
              }}
              disabled={userRole === 'viewer'}
              className="w-full text-left px-3.5 py-2 text-xs text-rose-600 flex items-center gap-2 hover:bg-rose-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-semibold cursor-pointer"
            >
              <Trash2 size={13} className="text-rose-500" />
              Remove Ad Block
            </button>
          </div>
        </>
      )}

      {/* Move Coordinate Modal */}
      {moveAdTarget && (
        <div className="fixed inset-0 bg-slate-900/60 z-[200] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-250 w-full max-w-sm overflow-hidden p-5 space-y-4 animate-in zoom-in duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-slate-800 uppercase tracking-tight text-xs flex items-center gap-1.5">
                <Move size={14} className="text-indigo-500" />
                Move Ad Block Location
              </h3>
              <button 
                onClick={() => setMoveAdTarget(null)}
                className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="text-xs space-y-1.5 text-slate-500">
              <p className="font-semibold text-slate-700">Advertiser: <span className="text-indigo-600">{moveAdTarget.client}</span></p>
              <p>Translate the slot coordinates manually or use nudge keys below (step size in millimetres).</p>
            </div>

            <div className="grid grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">Position X (mm)</label>
                <input 
                  type="number" 
                  value={newX} 
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewX(val === '' ? '' as any : Number(val));
                  }}
                  className="w-full bg-slate-50 border border-slate-200 focus:border-blue-500 focus:outline-none rounded px-2.5 py-1.5 font-mono text-slate-800 font-medium" 
                />
                <p className="text-[9px] text-slate-400 mt-1">Min 0 / Max {page.width - moveAdTarget.width}mm</p>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">Position Y (mm)</label>
                <input 
                  type="number" 
                  value={newY} 
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewY(val === '' ? '' as any : Number(val));
                  }}
                  className="w-full bg-slate-50 border border-slate-200 focus:border-blue-500 focus:outline-none rounded px-2.5 py-1.5 font-mono text-slate-800 font-medium" 
                />
                <p className="text-[9px] text-slate-400 mt-1">Min 0 / Max {page.height - moveAdTarget.height}mm</p>
              </div>
            </div>

            {/* Direct Nudge controls */}
            <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200 text-xs">
              <span className="block text-[9px] font-mono uppercase font-extrabold text-slate-400 mb-2 text-center">Nudge Controls (5mm units)</span>
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setNewY(prev => Math.max(0, prev - 5))}
                  className="px-3 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded font-semibold text-slate-700 cursor-pointer shadow-sm text-xs"
                  title="Move Up 5mm"
                >
                  ▲ Up
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setNewX(prev => Math.max(0, prev - 5))}
                    className="px-3 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded font-semibold text-slate-700 cursor-pointer shadow-sm text-xs"
                    title="Move Left 5mm"
                  >
                    ◀ Left
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewX(prev => Math.min(page.width - moveAdTarget.width, prev + 5))}
                    className="px-3 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded font-semibold text-slate-700 cursor-pointer shadow-sm text-xs"
                    title="Move Right 5mm"
                  >
                    Right ▶
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setNewY(prev => Math.min(page.height - moveAdTarget.height, prev + 5))}
                  className="px-3 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded font-semibold text-slate-700 cursor-pointer shadow-sm text-xs"
                  title="Move Down 5mm"
                >
                  ▼ Down
                </button>
              </div>
            </div>

            {(() => {
              const valX = Math.round(Math.min(page.width - moveAdTarget.width, Math.max(0, newX || 0)));
              const valY = Math.round(Math.min(page.height - moveAdTarget.height, Math.max(0, newY || 0)));
              
              let { isColliding, reason } = checkCollision(moveAdTarget.id, valX, valY, moveAdTarget.width, moveAdTarget.height, 3);
              let finalPlacedX = valX;
              let finalPlacedY = valY;
              let isAutoShifted = false;

              if (isColliding) {
                const adjusted = findAdjustedPositionForResize(moveAdTarget.id, valX, valY, moveAdTarget.width, moveAdTarget.height);
                if (adjusted) {
                  finalPlacedX = adjusted.x;
                  finalPlacedY = adjusted.y;
                  isColliding = false;
                  isAutoShifted = true;
                }
              }

              return (
                <div className="space-y-4">
                  {isAutoShifted && (
                    <div className="p-2.5 bg-blue-50 border border-blue-200 rounded text-[11px] text-blue-700 flex items-start gap-1.5">
                      <HelpCircle size={14} className="shrink-0 mt-0.5 text-blue-500 animate-pulse" />
                      <span>💡 Target position overlaps slightly. Ad will adjust to ({finalPlacedX}, {finalPlacedY}mm) to clear the buffer safely.</span>
                    </div>
                  )}

                  {isColliding && !isAutoShifted && (
                    <div className="p-2.5 bg-rose-50 border border-rose-250 rounded text-[11px] text-rose-700 flex items-start gap-1.5">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                      <span>{reason || "Position block overlaps and cannot find closest adjacent workspace slot."}</span>
                    </div>
                  )}
                  
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setMoveAdTarget(null)}
                      className="px-3 py-1.5 border border-slate-200 rounded hover:bg-slate-50 font-semibold text-slate-600 text-xs transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isColliding && !isAutoShifted) {
                          setSpaceAllocationError({ width: moveAdTarget.width, height: moveAdTarget.height, pageNumber: page.pageNumber });
                          return;
                        }
                        onUpdateAd(moveAdTarget.id, {
                          x: finalPlacedX,
                          y: finalPlacedY
                        });
                        setMoveAdTarget(null);
                      }}
                      className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold text-xs transition-colors shadow-sm cursor-pointer"
                    >
                      Save Position
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

    </div>
  );
};
