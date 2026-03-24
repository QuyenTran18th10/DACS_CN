"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import {
  GoogleMap,
  useJsApiLoader,
  Polygon,
  Marker,
  InfoWindow,
  OverlayView,
  Polyline,
} from "@react-google-maps/api";
import {
  FaMap,
  FaSatellite,
  FaRuler,
  FaExpand,
  FaCompress,
  FaDrawPolygon,
  FaLayerGroup,
  FaDirections,
  FaMapMarkerAlt,
  FaSearch,
  FaTimes,
  FaMapPin,
} from "react-icons/fa";
import { calculateDistance } from "../utils/coordinateConverter";
import { calculatePolygonArea } from "../utils/gisUtils";
import PlanningOverlay from "./PlanningOverlay";
import DirectionsPanel from "./DirectionsPanel";
import NearbyPlacesPanel from "./NearbyPlacesPanel";
import SearchPanel from "./SearchPanel";
import PlaceDetailCard from "./PlaceDetailCard";
import { getPlaceByCoordinates } from "../utils/nominatimService";
import useGISLogic from "../hooks/useGISLogic";
import usePropertyLogic from "../hooks/usePropertyLogic";

const GOOGLE_MAPS_API_KEY = "AIzaSyDhjP2YOGxpCbsp7HatnQXGsKutiIXwmuo";
const libraries = ["drawing", "geometry", "places"];
const SERVER_URL = "http://localhost:5000";

const GoogleMapComponent = ({
  center = { lat: 10.8231, lng: 106.6297 },
  zoom = 15,
  propertyBoundary = null,
  propertyArea = null,
  planningData = null,
  height = "600px",
  showControls = true,
  onMapClick = null,
  showMode = "property",
  onBoundaryAdd,
  onDistrictSelect,
}) => {
  const { isLoaded, loadError } = useJsApiLoader({
    googleMapsApiKey: GOOGLE_MAPS_API_KEY,
    libraries,
  });

  // ===== STATE =====
  const [propertyCenter, setPropertyCenter] = useState(center);
  const [mapType, setMapType] = useState("roadmap");
  const [showBoundaryLayer, setShowBoundaryLayer] = useState(true);
  const [showPlanningLayer, setShowPlanningLayer] = useState(false);
  const [boundaryOpacity, setBoundaryOpacity] = useState(0.5);

  const [measurementMode, setMeasurementMode] = useState(false);
  const [measurementPoints, setMeasurementPoints] = useState([]);
  const [measurementDistance, setMeasurementDistance] = useState(0);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedPoint, setSelectedPoint] = useState(null);
  const [showDirections, setShowDirections] = useState(false);
  const [showNearbyPlaces, setShowNearbyPlaces] = useState(false);
  const [routeData, setRouteData] = useState(null);

  const mapRef = useRef(null);
  const containerRef = useRef(null);
  const routePolylineRef = useRef(null);

  const [planningOpacity, setPlanningOpacity] = useState(0.7);
  const [showSearch, setShowSearch] = useState(false);
  const [clickPointMode, setClickPointMode] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [placeDetailBoundaries, setPlaceDetailBoundaries] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [clickMarker, setClickMarker] = useState(null);
  const [boundaryCalculatedArea, setBoundaryCalculatedArea] = useState(null);
  const [isMapReady, setIsMapReady] = useState(false);

  // ===== CUSTOM HOOKS =====
  const {
    selectedBoundaries,
    boundaryOpacities,
    setBoundaryOpacities,
    handleSearchSelect,
    handleRemoveBoundary,
    handleClearAllBoundaries,
    calculatedArea,
    sortedData,
    mapNameToId,
    handleSelectByCoordinates,
    restoreBoundaries,
  } = useGISLogic(mapRef, setPlaceDetailBoundaries);

  const {
    selectedProperty,
    setSelectedProperty,
    propertyMarkers,
    relatedProperties,
    fetchProperties,
    handlePropertySelect,
  } = usePropertyLogic(mapRef);

  // ===== HANDLERS =====
  const onLoad = useCallback((map) => {
    mapRef.current = map;
    setIsMapReady(true); // ✅ Set flag khi map ready
    console.log("🗺️ [GoogleMap] Map loaded and ready");
  }, []);

  useEffect(() => {
    if (propertyBoundary && propertyBoundary.length >= 3 && isLoaded) {
      const area = calculatePolygonArea([propertyBoundary]);
      setBoundaryCalculatedArea(area);
    }
  }, [propertyBoundary, isLoaded]);

  const getPolygonCenter = useCallback((coords) => {
    if (!coords || coords.length === 0) return null;
    let totalLat = 0;
    let totalLng = 0;
    const points = Array.isArray(coords[0]) ? coords.flat() : coords;
    points.forEach((point) => {
      totalLat += point.lat;
      totalLng += point.lng;
    });
    return {
      lat: totalLat / points.length,
      lng: totalLng / points.length,
    };
  }, []);

  const handleSearchCommit = async (query) => {
    setSearchLoading(true);
    setSearchError(null);
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        query
      )}&format=json&countrycodes=vn&limit=1&addressdetails=1`;
      const response = await fetch(url);
      const data = await response.json();
      const result = data.length > 0 ? data[0] : null;

      if (result) {
        const place = {
          ...result,
          lat: Number.parseFloat(result.lat),
          lng: Number.parseFloat(result.lon || result.lng),
        };
        setSelectedPlace(place);
        setSelectedProperty(null);

        if (mapRef.current) {
          mapRef.current.panTo({ lat: place.lat, lng: place.lng });
          mapRef.current.setZoom(16);
        }

        const address = result.address || {};
        const queryParts = query
          .split(",")
          .map((part) => part.trim())
          .reverse();
        const levels = [];

        const level1_name =
          queryParts.length > 0
            ? queryParts.shift()
            : address.state || address.province || address.county || "";

        const level1s = mapNameToId("level1", level1_name, sortedData);
        if (level1s.length > 0) levels.push(...level1s);

        const level1_ids = level1s.map((l) => l.id);
        const level2_name = queryParts.length > 0 ? queryParts.shift() : null;
        const level2 =
          level2_name && level1_ids.length > 0
            ? mapNameToId("level2", level2_name, sortedData, { level1_ids })
            : null;
        if (level2) levels.push(level2);

        const level2_ids = level2 ? [level2.id] : [];
        const level3_name = queryParts.length > 0 ? queryParts.shift() : null;
        const level3 =
          level2_ids.length > 0 && level3_name
            ? mapNameToId("level3", level3_name, sortedData, { level2_ids })
            : null;
        if (level3) levels.push(level3);

        await Promise.all(levels.map((level) => handleSearchSelect(level)));
        setPlaceDetailBoundaries(levels);

        const provinceId = level1s.length > 0 ? level1s[0].id : null;
        const districtId = level2 ? level2.id : null;

        if (provinceId) {
          await fetchProperties(provinceId, districtId);
        }
      } else {
        setSearchError("Không tìm thấy địa điểm.");
      }
    } catch (err) {
      console.error("[v0] Search error:", err);
      setSearchError("Lỗi khi tìm kiếm.");
    } finally {
      setSearchLoading(false);
    }
  };

  const processMapClick = useCallback(
    async (lat, lng) => {
      try {
        console.log("🔍 [processMapClick] START:", { lat, lng }); // ← DEBUG 1

        // A. Lấy thông tin địa điểm
        const placeInfo = await getPlaceByCoordinates(lat, lng);
        const place = {
          ...(placeInfo || {}),
          lat,
          lng,
          display_name:
            placeInfo?.display_name ||
            `Vị trí: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          type: placeInfo?.type || "Selected Location",
        };
        setSelectedPlace(place);
        setSelectedProperty(null);

        console.log("🔍 [processMapClick] Place info:", place); // ← DEBUG 2

        // B. Tìm ranh giới GIS
        const foundBoundaries = await handleSelectByCoordinates(lat, lng);
        console.log("🔍 [processMapClick] Found boundaries:", foundBoundaries); // ← DEBUG 3

        // C. Fetch properties nếu tìm được ranh giới
        if (foundBoundaries && foundBoundaries.length > 0) {
          const province = foundBoundaries.find((b) => b.level === 1);
          const district = foundBoundaries.find((b) => b.level === 2);

          console.log("🔍 [processMapClick] Province:", province); // ← DEBUG 4
          console.log("🔍 [processMapClick] District:", district); // ← DEBUG 5

          if (province) {
            const provinceId = province.level1_id;
            const districtId = district?.level2_id || null;

            console.log("🔍 [processMapClick] Calling fetchProperties with:", {
              provinceId,
              districtId,
            }); // ← DEBUG 6

            await fetchProperties(provinceId, districtId);

            console.log("✅ [processMapClick] fetchProperties completed"); // ← DEBUG 7
          } else {
            console.warn(
              "⚠️ [processMapClick] No province found in boundaries!"
            ); // ← DEBUG 8
          }
        } else {
          console.warn(
            "⚠️ [processMapClick] No boundaries found at this location!"
          ); // ← DEBUG 9
        }
      } catch (err) {
        console.error("❌ [processMapClick] Error:", err); // ← DEBUG 10
      }
    },
    [
      handleSelectByCoordinates,
      fetchProperties,
      setSelectedPlace,
      setSelectedProperty,
    ]
  );

  const handleMapClickOverride = useCallback(
    async (e) => {
      if (e.placeId) {
        e.stop();
        if (measurementMode) {
          const newPoint = { lat: e.latLng.lat(), lng: e.latLng.lng() };
          setMeasurementPoints((prev) => [...prev, newPoint]);
          return;
        }
        const lat = e.latLng.lat();
        const lng = e.latLng.lng();
        setClickMarker({ lat, lng });
        await processMapClick(lat, lng);
        return;
      }

      if (measurementMode) {
        const newPoint = { lat: e.latLng.lat(), lng: e.latLng.lng() };
        setMeasurementPoints((prev) => [...prev, newPoint]);
        return;
      }

      if (clickPointMode) {
        const lat = e.latLng.lat();
        const lng = e.latLng.lng();
        setClickMarker({ lat, lng });
        await processMapClick(lat, lng);
        return;
      }

      if (onMapClick) onMapClick(e);
      setSelectedPoint(null);
    },
    [measurementMode, clickPointMode, onMapClick, processMapClick]
  );

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch((err) => {
        console.error(
          `Error attempting to enable full-screen mode: ${err.message}`
        );
      });
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (measurementPoints.length > 1) {
      let totalDistance = 0;
      for (let i = 0; i < measurementPoints.length - 1; i++) {
        totalDistance += calculateDistance(
          measurementPoints[i],
          measurementPoints[i + 1]
        );
      }
      setMeasurementDistance(totalDistance);
    } else {
      setMeasurementDistance(0);
    }
  }, [measurementPoints]);

  useEffect(() => {
    if (!mapRef.current) return;

    // Xóa đường cũ nếu có
    if (routePolylineRef.current) {
      routePolylineRef.current.setMap(null);
      routePolylineRef.current = null;
    }

    // Vẽ đường mới nếu có dữ liệu routeData
    if (routeData && routeData.coordinates) {
      routePolylineRef.current = new window.google.maps.Polyline({
        path: routeData.coordinates,
        geodesic: true,
        strokeColor: "#4285F4", // Màu xanh Google Blue
        strokeOpacity: 0.9,
        strokeWeight: 5, // Độ dày nét vẽ
        zIndex: 1000, // Hiển thị lên trên cùng
      });
      routePolylineRef.current.setMap(mapRef.current);
    }
  }, [routeData]);

  // ✅ === SAVE MAP STATE (UPDATE) ===
  useEffect(() => {
    if (clickMarker || selectedPlace || selectedProperty) {
      const mapState = {
        clickMarker,
        selectedPlace,
        selectedProperty,
        placeDetailBoundaries,

        // ✅ LƯU POLYGON DATA
        selectedBoundaries: selectedBoundaries.map((b) => ({
          id: b.id,
          name: b.name,
          level: b.level,
          type: b.type,
          color: b.color,
          coordinates: b.coordinates, // ✅ Polygon coordinates
          level1_id: b.level1_id,
          level2_id: b.level2_id,
          level3_id: b.level3_id,
        })),

        // ✅ LƯU BOUNDARY OPACITIES
        boundaryOpacities: boundaryOpacities,

        propertyMarkersData: propertyMarkers.map((p) => ({
          MaTTND: p.MaTTND,
          TieuDe: p.TieuDe,
          GPS_Lat: p.GPS_Lat,
          GPS_Lng: p.GPS_Lng,
          Gia: p.Gia,
          DienTich: p.DienTich,
          HinhAnh: p.HinhAnh,
        })),
        relatedPropertiesData: relatedProperties.map((p) => ({
          MaTTND: p.MaTTND,
          TieuDe: p.TieuDe,
          GPS_Lat: p.GPS_Lat,
          GPS_Lng: p.GPS_Lng,
          Gia: p.Gia,
          DienTich: p.DienTich,
          HinhAnh: p.HinhAnh,
        })),
        timestamp: Date.now(),
        mapCenter: {
          lat: mapRef.current?.getCenter()?.lat(),
          lng: mapRef.current?.getCenter()?.lng(),
        },
        mapZoom: mapRef.current?.getZoom(),
      };

      localStorage.setItem("mapState", JSON.stringify(mapState));
      console.log("💾 [MapState] Saved (with polygons):", {
        boundaries: mapState.selectedBoundaries.length,
        markers: mapState.propertyMarkersData.length,
      });
    }
  }, [
    clickMarker,
    selectedPlace,
    selectedProperty,
    placeDetailBoundaries,
    selectedBoundaries, // ✅ Thêm dependency
    boundaryOpacities, // ✅ Thêm dependency
    propertyMarkers,
    relatedProperties,
  ]);

  // ✅ RESTORE effect - THÊM LOG CHI TIẾT
  useEffect(() => {
    console.log("🔍 [RESTORE] Effect triggered:", {
      isLoaded,
      isMapReady,
      hasMapRef: !!mapRef.current,
    });

    if (!isLoaded || !isMapReady || !mapRef.current) {
      console.log("⏸️ [RESTORE] Skipped - Map not ready:", {
        isLoaded,
        isMapReady,
        hasMapRef: !!mapRef.current,
      });
      return;
    }

    console.log("✅ [RESTORE] Map is ready, checking localStorage...");

    const savedState = localStorage.getItem("mapState");
    console.log("🔍 [RESTORE] localStorage check:", !!savedState);

    if (savedState) {
      try {
        const mapState = JSON.parse(savedState);
        console.log("📦 [RESTORE] Parsed state:", {
          hasClickMarker: !!mapState.clickMarker,
          hasSelectedPlace: !!mapState.selectedPlace,
          boundaries: mapState.selectedBoundaries?.length || 0,
          markers: mapState.propertyMarkersData?.length || 0,
        });

        const now = Date.now();
        const AGE_LIMIT = 10 * 60 * 1000;
        const age = now - mapState.timestamp;

        if (age < AGE_LIMIT) {
          console.log("✅ [RESTORE] State valid, restoring...");

          // Restore map position
          if (mapState.mapCenter) {
            console.log("📍 [RESTORE] Pan to:", mapState.mapCenter);
            mapRef.current.panTo(mapState.mapCenter);
          }
          if (mapState.mapZoom) {
            console.log("🔍 [RESTORE] Zoom to:", mapState.mapZoom);
            mapRef.current.setZoom(mapState.mapZoom);
          }

          // ✅ Restore click marker
          if (mapState.clickMarker) {
            console.log("📌 [RESTORE] Click marker");
            setClickMarker(mapState.clickMarker);
          }

          // ✅ Restore selected place
          if (mapState.selectedPlace) {
            console.log("🏠 [RESTORE] Selected place");
            setSelectedPlace(mapState.selectedPlace);
          }

          // ✅ Restore selected property
          if (mapState.selectedProperty) {
            console.log("🏢 [RESTORE] Selected property");
            setSelectedProperty(mapState.selectedProperty);
          }

          // ✅ Restore place detail boundaries
          if (mapState.placeDetailBoundaries) {
            console.log(
              "🗺️ [RESTORE] Detail boundaries:",
              mapState.placeDetailBoundaries.length
            );
            setPlaceDetailBoundaries(mapState.placeDetailBoundaries);
          }

          // ✅ RESTORE POLYGONS
          if (
            mapState.selectedBoundaries &&
            mapState.selectedBoundaries.length > 0
          ) {
            console.log(
              "🔷 [RESTORE] Restoring polygons:",
              mapState.selectedBoundaries.length
            );

            if (typeof restoreBoundaries === "function") {
              restoreBoundaries(mapState.selectedBoundaries);
              console.log("✅ [RESTORE] Polygons restored");
            } else {
              console.error("❌ [RESTORE] restoreBoundaries not available");
              // Fallback: Use handleSearchSelect for each boundary
              if (
                mapState.placeDetailBoundaries &&
                mapState.placeDetailBoundaries.length > 0
              ) {
                console.log(
                  "⚠️ [RESTORE] Using fallback with handleSearchSelect"
                );
                Promise.all(
                  mapState.placeDetailBoundaries.map((b) =>
                    handleSearchSelect(b)
                  )
                )
                  .then(() => {
                    console.log(
                      "✅ [RESTORE] Boundaries restored via handleSearchSelect"
                    );
                  })
                  .catch((err) => {
                    console.error("❌ [RESTORE] Fallback failed:", err);
                  });
              }
            }
          }

          // ✅ Restore opacities
          if (mapState.boundaryOpacities) {
            console.log("💫 [RESTORE] Opacities");
            setBoundaryOpacities(mapState.boundaryOpacities);
          }

          // ✅ Restore property markers
          if (
            mapState.propertyMarkersData &&
            mapState.propertyMarkersData.length > 0
          ) {
            console.log(
              "📍 [RESTORE] Property markers:",
              mapState.propertyMarkersData.length
            );
          }

          console.log("🎉 [RESTORE] Complete!");
        } else {
          console.log("⏰ [RESTORE] State expired, clearing...");
          localStorage.removeItem("mapState");
        }
      } catch (err) {
        console.error("❌ [RESTORE] Error:", err);
        localStorage.removeItem("mapState");
      }
    } else {
      console.log("ℹ️ [RESTORE] No saved state");
    }
  }, [isLoaded, isMapReady, restoreBoundaries]);

  // ✅ SAVE effect - THÊM LOG CHI TIẾT
  useEffect(() => {
    console.log("🔍 [Save Check] Dependencies changed:", {
      hasClickMarker: !!clickMarker,
      hasSelectedPlace: !!selectedPlace,
      hasSelectedProperty: !!selectedProperty,
      selectedBoundaries: selectedBoundaries.length,
    });

    if (clickMarker || selectedPlace || selectedProperty) {
      const mapState = {
        clickMarker,
        selectedPlace,
        selectedProperty,
        placeDetailBoundaries,
        selectedBoundaries: selectedBoundaries.map((b) => ({
          id: b.id,
          name: b.name,
          level: b.level,
          type: b.type,
          color: b.color,
          coordinates: b.coordinates,
          level1_id: b.level1_id,
          level2_id: b.level2_id,
          level3_id: b.level3_id,
        })),
        boundaryOpacities: boundaryOpacities,
        propertyMarkersData: propertyMarkers.map((p) => ({
          MaTTND: p.MaTTND,
          TieuDe: p.TieuDe,
          GPS_Lat: p.GPS_Lat,
          GPS_Lng: p.GPS_Lng,
          Gia: p.Gia,
          DienTich: p.DienTich,
          HinhAnh: p.HinhAnh,
        })),
        relatedPropertiesData: relatedProperties.map((p) => ({
          MaTTND: p.MaTTND,
          TieuDe: p.TieuDe,
          GPS_Lat: p.GPS_Lat,
          GPS_Lng: p.GPS_Lng,
          Gia: p.Gia,
          DienTich: p.DienTich,
          HinhAnh: p.HinhAnh,
        })),
        timestamp: Date.now(),
        mapCenter: mapRef.current
          ? {
            lat: mapRef.current.getCenter()?.lat(),
            lng: mapRef.current.getCenter()?.lng(),
          }
          : null,
        mapZoom: mapRef.current?.getZoom(),
      };

      console.log("💾 [SAVE] Saving state to localStorage:", {
        clickMarker: mapState.clickMarker,
        selectedPlace: !!mapState.selectedPlace,
        selectedProperty: !!mapState.selectedProperty,
        boundaries: mapState.selectedBoundaries.length,
        markers: mapState.propertyMarkersData.length,
        related: mapState.relatedPropertiesData.length,
      });

      localStorage.setItem("mapState", JSON.stringify(mapState));

      // ✅ Verify save
      const saved = localStorage.getItem("mapState");
      console.log("✅ [SAVE] Verified in localStorage:", !!saved);
    }
  }, [
    clickMarker,
    selectedPlace,
    selectedProperty,
    placeDetailBoundaries,
    selectedBoundaries,
    boundaryOpacities,
    propertyMarkers,
    relatedProperties,
  ]);

  // ===== LOADING STATES =====
  if (loadError) {
    return (
      <div className="flex items-center justify-center h-96 bg-gradient-to-br from-red-50 to-red-100 rounded-2xl animate-fadeIn">
        <div className="p-8 text-center bg-white shadow-2xl rounded-xl">
          <div className="mb-4 text-6xl animate-bounce">⚠️</div>
          <h3 className="mb-2 text-2xl font-bold text-red-600">
            Lỗi tải bản đồ
          </h3>
          <p className="text-gray-600">
            Vui lòng kiểm tra kết nối hoặc API key
          </p>
        </div>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="flex items-center justify-center h-96 bg-gradient-to-br from-blue-50 to-indigo-100 rounded-2xl animate-fadeIn">
        <div className="text-center">
          <div className="relative w-16 h-16 mx-auto mb-6">
            <div className="absolute inset-0 border-4 border-blue-200 rounded-full"></div>
            <div className="absolute inset-0 border-4 rounded-full border-t-blue-600 animate-spin"></div>
          </div>
          <p className="text-xl font-bold text-gray-700 animate-pulse">
            Đang tải bản đồ...
          </p>
        </div>
      </div>
    );
  }

  const boundaryCenter = propertyBoundary
    ? getPolygonCenter(propertyBoundary)
    : null;
  const displayArea = propertyArea || boundaryCalculatedArea;

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden transition-all duration-500 bg-white shadow-2xl rounded-2xl ${isFullscreen ? "fixed inset-0 z-50 rounded-none" : ""
        }`}
      style={{
        // CÔNG THỨC: Chiều cao = 100% màn hình (100vh) - Chiều cao Navbar (82px)
        height: isFullscreen ? "100vh" : "calc(100vh - 82px)",

        // Fullscreen thì không nên để margin (để 0), bình thường thì cách top 82px
        marginTop: isFullscreen ? "0px" : "82px",
      }}
    >
      {/* ===== CONTROL PANEL (TOP LEFT) - FIXED POSITION ===== */}
      {showControls && (
        <div
          className="absolute z-10 space-y-3 left-4 animate-slideInLeft max-h-[80vh] overflow-y-auto [&::-webkit-scrollbar]:hidden"
          style={{
            top: isFullscreen ? "0px" : "10px", // 96px = 80px navbar + 16px gap
          }}
        >
          {/* 1. MAP TYPE */}
          <div className="p-2 bg-white shadow-lg md:p-3 rounded-xl backdrop-blur-sm bg-opacity-95">
            <div className="hidden mb-2 text-xs font-bold tracking-wide text-gray-600 md:block">
              LOẠI BẢN ĐỒ
            </div>
            <div className="flex gap-1.5 md:gap-2">
              <button
                onClick={() => setMapType("roadmap")}
                className={`flex items-center justify-center md:justify-start gap-2 px-2 py-2 md:px-4 md:py-2.5 text-xs md:text-sm font-bold transition-all duration-300 rounded-lg ${mapType === "roadmap"
                    ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg scale-105"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 hover:scale-105"
                  }`}
              >
                <FaMap
                  className={mapType === "roadmap" ? "animate-pulse" : ""}
                />
                <span className="hidden md:inline">Đường</span>
              </button>

              <button
                onClick={() => setMapType("satellite")}
                className={`flex items-center justify-center md:justify-start gap-2 px-2 py-2 md:px-4 md:py-2.5 text-xs md:text-sm font-bold transition-all duration-300 rounded-lg ${mapType === "satellite"
                    ? "bg-gradient-to-r from-green-600 to-emerald-600 text-white shadow-lg scale-105"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 hover:scale-105"
                  }`}
              >
                <FaSatellite
                  className={mapType === "satellite" ? "animate-pulse" : ""}
                />
                <span className="hidden md:inline">Vệ tinh</span>
              </button>
            </div>
          </div>

          {/* 2. LAYERS & TOOLS */}
          <div className="p-2 space-y-2 bg-white shadow-lg md:p-3 rounded-xl backdrop-blur-sm bg-opacity-95">
            <div className="hidden mb-1 text-xs font-bold tracking-wide text-gray-600 md:block">
              CÔNG CỤ & LỚP
            </div>

            {/* Planning Layer */}
            {planningData && (
              <div className="pb-2 space-y-2 border-b border-gray-100">
                <button
                  onClick={() => setShowPlanningLayer(!showPlanningLayer)}
                  className={`flex items-center justify-between w-full px-3 py-2 text-sm font-bold transition-all duration-300 rounded-lg ${showPlanningLayer
                      ? "bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-md"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                >
                  <div className="flex items-center gap-2">
                    <FaLayerGroup /> <span>Quy hoạch</span>
                  </div>
                </button>
                {showPlanningLayer && (
                  <div className="px-1 space-y-2 animate-slideInTop">
                    <div className="flex items-center justify-between text-[10px] font-bold text-gray-500 uppercase tracking-wide">
                      <span>Độ mờ</span>
                      <span>{Math.round(planningOpacity * 100)}%</span>
                    </div>

                    {/* Custom Gradient Slider */}
                    <div className="relative h-2 overflow-hidden bg-gray-200 rounded-full">
                      {/* Filled portion */}
                      <div
                        className="absolute h-full transition-all duration-200 rounded-full bg-gradient-to-r from-purple-600 to-pink-600"
                        style={{
                          width: `${planningOpacity * 100}%`,
                        }}
                      />

                      {/* Invisible range input */}
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={planningOpacity * 100}
                        onChange={(e) =>
                          setPlanningOpacity(parseInt(e.target.value) / 100)
                        }
                        className="absolute top-0 left-0 z-10 w-full h-full opacity-0 cursor-pointer"
                      />

                      {/* Custom thumb */}
                      <div
                        className="absolute w-4 h-4 transition-all duration-200 border-2 border-white rounded-full shadow-lg pointer-events-none top-1/2"
                        style={{
                          left: `calc(${planningOpacity * 100}% - 8px)`,
                          transform: "translateY(-50%)",
                          background: "linear-gradient(to right, #9333ea, #db2777)",
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Property Boundary */}
            {propertyBoundary && (
              <div className="pb-2 space-y-2 border-b border-gray-100">
                <button
                  onClick={() => setShowBoundaryLayer(!showBoundaryLayer)}
                  className={`flex items-center justify-between w-full px-3 py-2 text-sm font-bold transition-all duration-300 rounded-lg ${showBoundaryLayer
                      ? "bg-gradient-to-r from-red-600 to-orange-600 text-white shadow-md"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                >
                  <div className="flex items-center gap-2">
                    <FaDrawPolygon className="text-sm" />
                    <span>Khung viền</span>
                  </div>
                </button>
                {showBoundaryLayer && (
                  <div className="px-1 space-y-2 animate-slideInTop">
                    <div className="flex items-center justify-between text-[10px] font-bold text-gray-500 uppercase tracking-wide">
                      <span>Độ mờ</span>
                      <span>{Math.round(boundaryOpacity * 100)}%</span>
                    </div>

                    {/* Custom Gradient Slider */}
                    <div className="relative h-2 overflow-hidden bg-gray-200 rounded-full">
                      {/* Filled portion */}
                      <div
                        className="absolute h-full transition-all duration-200 rounded-full bg-gradient-to-r from-red-600 to-orange-600"
                        style={{
                          width: `${boundaryOpacity * 100}%`,
                        }}
                      />

                      {/* Invisible range input */}
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={boundaryOpacity * 100}
                        onChange={(e) =>
                          setBoundaryOpacity(parseInt(e.target.value) / 100)
                        }
                        className="absolute top-0 left-0 z-10 w-full h-full opacity-0 cursor-pointer"
                      />

                      {/* Custom thumb */}
                      <div
                        className="absolute w-4 h-4 transition-all duration-200 border-2 border-white rounded-full shadow-lg pointer-events-none top-1/2"
                        style={{
                          left: `calc(${boundaryOpacity * 100}% - 8px)`,
                          transform: "translateY(-50%)",
                          background: "linear-gradient(to right, #dc2626, #ea580c)",
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tools Grid */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={toggleFullscreen}
                className="flex items-center justify-center gap-2 px-2 py-2 text-xs font-bold text-gray-700 transition-all bg-gray-100 rounded-lg hover:bg-blue-100 hover:text-blue-600"
                title="Toàn màn hình"
              >
                {isFullscreen ? <FaCompress /> : <FaExpand />}
              </button>

              <button
                onClick={() => setShowSearch(!showSearch)}
                className={`flex items-center justify-center gap-2 px-2 py-2 text-xs font-bold rounded-lg transition-all ${showSearch
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                title="Tìm kiếm"
              >
                <FaSearch />
              </button>

              <button
                onClick={() => setClickPointMode(!clickPointMode)}
                className={`flex items-center justify-center gap-2 px-2 py-2 text-xs font-bold rounded-lg transition-all ${clickPointMode
                    ? "bg-green-600 text-white animate-pulse"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                title="Chọn điểm"
              >
                <FaMapMarkerAlt />
              </button>

              <button
                onClick={() => {
                  if (measurementMode) {
                    setMeasurementPoints([]);
                    setMeasurementDistance(0);
                  }
                  setMeasurementMode(!measurementMode);
                }}
                className={`flex items-center justify-center gap-2 px-2 py-2 text-xs font-bold rounded-lg transition-all ${measurementMode
                    ? "bg-orange-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                title="Đo đạc"
              >
                <FaRuler />
              </button>
            </div>

            {/* Directions & Nearby */}
            {propertyCenter && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setShowDirections(!showDirections)}
                  className={`flex items-center justify-center gap-2 px-2 py-2 text-xs font-bold rounded-lg transition-all ${showDirections
                      ? "bg-purple-600 text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                >
                  <FaDirections />
                </button>
                <button
                  onClick={() => setShowNearbyPlaces(!showNearbyPlaces)}
                  className={`flex items-center justify-center gap-2 px-2 py-2 text-xs font-bold rounded-lg transition-all ${showNearbyPlaces
                      ? "bg-pink-600 text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                >
                  <FaMapPin />
                </button>
              </div>
            )}
          </div>

          {/* MEASUREMENT RESULT */}
          {measurementMode && measurementPoints.length > 0 && (
            <div className="p-3 bg-white border-l-4 border-orange-500 shadow-lg rounded-xl animate-slideInTop">
              <div className="text-[10px] font-bold text-gray-500 uppercase">
                KHOẢNG CÁCH
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="text-xl font-bold text-orange-600">
                  {measurementDistance.toFixed(2)}m
                </span>
                <button
                  onClick={() => {
                    setMeasurementPoints([]);
                    setMeasurementDistance(0);
                  }}
                  className="p-1 text-gray-400 transition-colors hover:text-red-500"
                >
                  <FaTimes />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== PANELS ===== */}
      {showDirections && propertyCenter && (
        <div className="animate-slideInRight">
          <DirectionsPanel
            propertyCenter={propertyCenter}
            mapRef={mapRef}
            onClose={() => {
              setShowDirections(false);
              setRouteData(null);
            }}
            onRouteChange={setRouteData}
          />
        </div>
      )}

      {showNearbyPlaces && propertyCenter && (
        <div className="animate-slideInRight">
          <NearbyPlacesPanel
            propertyCenter={propertyCenter}
            mapRef={mapRef}
            onClose={() => setShowNearbyPlaces(false)}
          />
        </div>
      )}

      {showSearch && (
        <div className="animate-slideInTop">
          <SearchPanel
            onClose={() => setShowSearch(false)}
            onSearchCommit={handleSearchCommit}
            onToggleClickMode={() => setClickPointMode(!clickPointMode)}
            isClickModeActive={clickPointMode}
            onBoundaryAdd={onBoundaryAdd}
            searchLoading={searchLoading}
            searchError={searchError}
          />
        </div>
      )}

      {(selectedPlace || selectedProperty) && (
        <div className="absolute z-20 transform -translate-x-1/2 bottom-4 left-1/2 animate-slideInBottom">
          <PlaceDetailCard
            place={selectedPlace}
            propertySummary={selectedProperty}
            relatedProperties={
              // ✅ FIX: Xử lý đúng HinhAnh array
              relatedProperties?.map((property) => {
                // ✅ Helper function để fix image path
                const fixImagePath = (imagePath) => {
                  if (!imagePath)
                    return "/placeholder.svg?height=200&width=300";
                  // ✅ Check nếu đã là full URL
                  if (
                    typeof imagePath === "string" &&
                    imagePath.startsWith("http")
                  ) {
                    return imagePath;
                  }
                  // ✅ Thêm SERVER_URL prefix
                  return `${SERVER_URL}${imagePath}`;
                };

                // ✅ Fix image array or single image
                let fixedHinhAnh = property.HinhAnh;

                if (Array.isArray(property.HinhAnh)) {
                  // ✅ Nếu là array → map từng item
                  fixedHinhAnh = property.HinhAnh.map(fixImagePath);
                } else if (property.HinhAnh) {
                  // ✅ Nếu là string → fix và wrap thành array
                  fixedHinhAnh = [fixImagePath(property.HinhAnh)];
                } else {
                  // ✅ Nếu null/undefined → default placeholder
                  fixedHinhAnh = ["/placeholder.svg?height=200&width=300"];
                }

                return {
                  ...property,
                  HinhAnh: fixedHinhAnh, // ✅ Array of fixed URLs
                };
              }) || []
            }
            boundaries={placeDetailBoundaries}
            onClose={() => {
              setSelectedPlace(null);
              setSelectedProperty(null);
              setClickMarker(null);
              setPlaceDetailBoundaries([]);
              localStorage.removeItem("mapState");
            }}
            onBoundaryClick={(boundary) => {
              if (boundary.MaTTND) {
                handlePropertySelect(boundary);
              }
            }}
            calculatedArea={calculatedArea}
            serverUrl={SERVER_URL}
          />
        </div>
      )}

      {/* ===== GOOGLE MAP ===== */}
      <GoogleMap
        mapContainerStyle={{ width: "100%", height: "100%" }}
        center={propertyCenter}
        zoom={zoom}
        mapTypeId={mapType}
        onClick={handleMapClickOverride}
        onLoad={onLoad}
        options={{
          streetViewControl: true,
          mapTypeControl: false,
          fullscreenControl: false,
          zoomControl: true,
          zoomControlOptions: {
            position: window.google?.maps?.ControlPosition?.RIGHT_CENTER,
          },
          styles:
            mapType === "roadmap"
              ? [
                {
                  featureType: "poi",
                  elementType: "labels",
                  stylers: [{ visibility: "off" }],
                },
              ]
              : [],
        }}
      >
        {/* Property Boundary */}
        {propertyBoundary && showBoundaryLayer && (
          <>
            <Polygon
              paths={propertyBoundary}
              options={{
                strokeColor: "#FF0000",
                strokeOpacity: 0.8,
                strokeWeight: 2,
                fillColor: "#FF0000",
                fillOpacity: boundaryOpacity,
              }}
            />
            {propertyBoundary.map((point, idx) => (
              <Marker
                key={`corner-${idx}`}
                position={point}
                label={{
                  text: `${idx + 1}`,
                  color: "#FFFFFF",
                  fontWeight: "bold",
                  fontSize: "12px",
                }}
                icon={{
                  path: window.google.maps.SymbolPath.CIRCLE,
                  fillColor: "#FF0000",
                  fillOpacity: 1,
                  strokeColor: "#FFFFFF",
                  strokeWeight: 2,
                  scale: 6,
                }}
              />
            ))}
            {boundaryCenter && displayArea && (
              <OverlayView
                position={boundaryCenter}
                mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
              >
                <div className="p-2 text-lg font-bold transform -translate-x-1/2 -translate-y-1/2 border border-red-500 rounded shadow-sm bg-white/90 whitespace-nowrap backdrop-blur-sm"
                  style={{
                    paddingRight: '135px'
                  }}
                >
                  {displayArea.toFixed(2)} m²
                </div>
              </OverlayView>
            )}
          </>
        )}

        {/* Admin Boundaries */}
        {showBoundaryLayer &&
          selectedBoundaries.map((boundary) => (
            <Polygon
              key={boundary.id}
              paths={boundary.coordinates}
              options={{
                strokeColor: boundary.color,
                strokeOpacity: 0.8,
                strokeWeight: 2,
                fillColor: boundary.color,
                fillOpacity: boundaryOpacities[boundary.id] || 0.5,
              }}
            />
          ))}

        {/* Property Markers */}
        {propertyMarkers.map((property) => {
          const isSelected = selectedProperty?.MaTTND === property.MaTTND;
          const lat = Number.parseFloat(property.GPS_Lat || 0);
          const lng = Number.parseFloat(property.GPS_Lng || 0);
          if (!lat || !lng) return null;
          return (
            <Marker
              key={property.MaTTND}
              position={{ lat, lng }}
              onClick={() => handlePropertySelect(property)}
              animation={
                isSelected ? window.google.maps.Animation.BOUNCE : null
              }
              icon={
                isSelected
                  ? {
                    path: window.google.maps.SymbolPath.CIRCLE,
                    fillColor: "#FF5733",
                    fillOpacity: 1.0,
                    strokeColor: "#FFFFFF",
                    strokeWeight: 3,
                    scale: 12,
                  }
                  : {
                    path: window.google.maps.SymbolPath.CIRCLE,
                    fillColor: "#007BFF",
                    fillOpacity: 0.8,
                    strokeWeight: 1,
                    strokeColor: "#FFFFFF",
                    scale: 8,
                  }
              }
            />
          );
        })}

        {/* Click Marker */}
        {clickMarker && (
          <Marker
            position={clickMarker}
            icon={{
              path: window.google.maps.SymbolPath.CIRCLE,
              scale: 10,
              fillColor: "#4285F4",
              fillOpacity: 1,
              strokeColor: "#FFFFFF",
              strokeWeight: 2,
            }}
          >
            <InfoWindow position={clickMarker}>
              <div className="p-1 text-sm">
                <h4 className="font-bold">Điểm được chọn</h4>
                <p className="text-xs">
                  {clickMarker.lat.toFixed(6)}, {clickMarker.lng.toFixed(6)}
                </p>
              </div>
            </InfoWindow>
          </Marker>
        )}

        <PlanningOverlay
          mapRef={mapRef}
          planningData={planningData}
          showPlanningLayer={showPlanningLayer}
          planningOpacity={planningOpacity}
        />

        {/* Measurement Polyline */}
        {measurementPoints.length > 0 && (
          <>
            <Polyline
              path={measurementPoints}
              options={{
                strokeColor: "#4285F4",
                strokeOpacity: 1.0,
                strokeWeight: 3,
                fillOpacity: 0,
              }}
            />
            {measurementPoints.map((pt, idx) => (
              <Marker
                key={`measure-${idx}`}
                position={pt}
                label={{ text: `${idx + 1}`, color: "white", fontSize: "12px" }}
                icon={{
                  path: window.google.maps.SymbolPath.CIRCLE,
                  scale: 6,
                  fillColor: "#4285F4",
                  fillOpacity: 1,
                  strokeColor: "#FFFFFF",
                  strokeWeight: 2,
                }}
              />
            ))}
          </>
        )}
      </GoogleMap>

      {/* ===== RIGHT BOTTOM PANEL - 100% TAILWIND ===== */}
      {selectedBoundaries.length > 0 && (
        <div className="absolute z-20 flex flex-col items-end gap-3 pointer-events-none bottom-4 right-4">
          {/* Header Card */}
          <div className="flex items-center justify-between w-full max-w-sm gap-3 p-3 transition-all duration-300 bg-white border-t-4 border-blue-600 shadow-2xl pointer-events-auto rounded-xl backdrop-blur-md bg-opacity-95 hover:shadow-blue-200">
            <div className="flex items-center gap-2">
              <div className="flex items-center justify-center w-8 h-8 transition-transform bg-blue-100 rounded-full hover:scale-110">
                <FaLayerGroup className="text-sm text-blue-600" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-gray-800">
                  Ranh giới HC
                </h4>
                <p className="text-[10px] text-gray-500 font-medium">
                  {selectedBoundaries.length} lớp
                </p>
              </div>
            </div>

            <button
              onClick={handleClearAllBoundaries}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white transition-all duration-300 bg-red-500 rounded-lg shadow-md hover:bg-red-600 hover:scale-105 hover:shadow-lg active:scale-95"
              title="Xóa tất cả ranh giới"
            >
              <FaTimes className="text-xs" />
              <span className="hidden sm:inline">Xóa tất cả</span>
            </button>
          </div>

          {/* Boundaries List */}
          <div className="flex flex-col w-full max-w-sm gap-2 overflow-y-auto pointer-events-auto max-h-[60vh] pr-1 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-gray-100 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-300 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:hover:bg-gray-400">
            {selectedBoundaries.map((boundary, index) => (
              <div
                key={boundary.id}
                className="relative p-3 transition-all duration-300 bg-white shadow-lg rounded-xl backdrop-blur-md bg-opacity-95 hover:shadow-2xl hover:-translate-y-1 animate-slideInRight"
                style={{
                  animationDelay: `${index * 50}ms`,
                  borderLeft: `4px solid ${boundary.color}`,
                }}
              >
                {/* Name + Level Badge + Remove Button */}
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center flex-1 min-w-0 gap-2">
                    <span
                      className="text-xs font-bold text-gray-800 truncate"
                      title={boundary.name}
                    >
                      {boundary.name}
                    </span>
                    <span
                      className="px-2 py-0.5 text-[10px] font-extrabold text-white rounded-full shadow-sm flex-shrink-0"
                      style={{ backgroundColor: boundary.color }}
                    >
                      {boundary.level === "level1"
                        ? "Tỉnh"
                        : boundary.level === "level2"
                          ? "Huyện"
                          : "Xã"}
                    </span>
                  </div>

                  <button
                    onClick={() => handleRemoveBoundary(boundary.id)}
                    className="flex items-center justify-center flex-shrink-0 w-6 h-6 text-gray-400 transition-all duration-300 rounded-full hover:text-red-500 hover:bg-red-50 hover:scale-110 active:scale-90"
                    title="Xóa lớp này"
                  >
                    <FaTimes className="text-xs" />
                  </button>
                </div>

                {/* Opacity Slider với Gradient */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wide">
                      Độ mờ
                    </span>
                    <span
                      className="px-2 py-0.5 text-xs font-bold text-white rounded-full shadow-sm"
                      style={{ backgroundColor: boundary.color }}
                    >
                      {Math.round(
                        (boundaryOpacities[boundary.id] || 0.5) * 100
                      )}
                      %
                    </span>
                  </div>

                  {/* Custom Gradient Slider */}
                  <div className="relative h-2 overflow-hidden bg-gray-200 rounded-full">
                    {/* Filled portion */}
                    <div
                      className="absolute top-0 left-0 h-full transition-all duration-200 rounded-full"
                      style={{
                        width: `${(boundaryOpacities[boundary.id] || 0.5) * 100
                          }%`,
                        backgroundColor: boundary.color,
                      }}
                    />

                    {/* Invisible range input */}
                    <input
                      type="range"
                      min="0.1"
                      max="1"
                      step="0.05"
                      value={boundaryOpacities[boundary.id] || 0.5}
                      onChange={(e) =>
                        setBoundaryOpacities((prev) => ({
                          ...prev,
                          [boundary.id]: parseFloat(e.target.value),
                        }))
                      }
                      className="absolute top-0 left-0 z-10 w-full h-full opacity-0 cursor-pointer"
                    />

                    {/* Custom thumb */}
                    <div
                      className="absolute w-4 h-4 transition-all duration-200 border-2 border-white rounded-full shadow-lg pointer-events-none top-1/2"
                      style={{
                        left: `calc(${(boundaryOpacities[boundary.id] || 0.5) * 100
                          }% - 8px)`,
                        transform: "translateY(-50%)",
                        backgroundColor: boundary.color,
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default GoogleMapComponent;
