"use client"

import { useState, useEffect } from "react"
import {
  FaTimes,
  FaSearch,
  FaSpinner,
  FaMapMarkerAlt,
  FaCity,
  FaBuilding,
  FaHome,
} from "react-icons/fa"
import { normalizeVietnamese } from "../utils/textNormalizer" // Đảm bảo file này tồn tại

// --- Helpers từ File 1 ---
const debounce = (func, delay) => {
  let timeout
  return (...args) => {
    clearTimeout(timeout)
    timeout = setTimeout(() => func(...args), delay)
  }
}

const fetchWithRetry = async (url, retries = 3, delay = 1000) => {
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url)
      if (response.ok) return response
    } catch (err) {
      console.warn("[Search] Fetch retry attempt", i + 1, "failed:", err)
    }
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
  throw new Error("Không thể kết nối đến máy chủ tìm kiếm")
}

const SearchPanel = ({
  onClose,
  onSearchCommit,
  onToggleClickMode,
  isClickModeActive,
  onBoundaryAdd, // Logic từ file 1
}) => {
  const [query, setQuery] = useState("")
  const [suggestions, setSuggestions] = useState([])
  const [sortedData, setSortedData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  // Load dữ liệu GIS nội bộ (từ File 2)
  useEffect(() => {
    const loadSortedData = async () => {
      try {
        const response = await fetch("/data/sorted.json")
        if (response.ok) {
          const data = await response.json()
          setSortedData(data)
        }
      } catch (err) {
        console.error("Error loading GIS data:", err)
      }
    }
    loadSortedData()
  }, [])

  // Logic parse ranh giới với hỗ trợ sáp nhập tỉnh
  const parseQueryForBoundaries = (q) => {
    if (!sortedData || !q.trim()) return []
    const normalizedQuery = normalizeVietnamese(q)
    const results = []
    const seen = new Set()
 
    sortedData.forEach((level1) => {
      const [l1Id, l1Name, l1Type, l1Romanized, level2s] = level1
      const normalizedName = normalizeVietnamese(l1Name)
      
      if (normalizedName.includes(normalizedQuery)) {
        // Tìm thấy tỉnh -> Kiểm tra xem có phải tỉnh sau sáp nhập không
        const romanizedKey = (l1Romanized || normalizedName)
          .replace(/[^a-zA-Z0-9]/g, "")
          .toLowerCase()
          .replace(/^(tinh|thanhpho)/, "")
        
        // Nếu là tỉnh sau sáp nhập, thêm cả các tỉnh cũ
        if (MERGED_TO_OLD_MAP[romanizedKey]) {
          const oldProvinceKeys = MERGED_TO_OLD_MAP[romanizedKey]
          
          oldProvinceKeys.forEach(oldKey => {
            sortedData.forEach((oldLevel1) => {
              const [oldL1Id, oldL1Name, oldL1Type, oldL1Romanized] = oldLevel1
              const oldRomanizedKey = (oldL1Romanized || normalizeVietnamese(oldL1Name))
                .replace(/[^a-zA-Z0-9]/g, "")
                .toLowerCase()
                .replace(/^(tinh|thanhpho)/, "")
              
              if (oldRomanizedKey === oldKey && !seen.has(oldL1Id)) {
                seen.add(oldL1Id)
                results.push({ 
                  id: oldL1Id, 
                  level1_id: oldL1Id,
                  name: oldL1Name, 
                  type: oldL1Type, 
                  level: "level1" 
                })
              }
            })
          })
        } else {
          // Tỉnh thông thường
          if (!seen.has(l1Id)) {
            seen.add(l1Id)
            results.push({ 
              id: l1Id, 
              level1_id: l1Id,
              name: l1Name, 
              type: l1Type, 
              level: "level1" 
            })
          }
        }
      }
 
      if (Array.isArray(level2s)) {
        level2s.forEach((level2) => {
          const [l2Id, l2Name, l2Type, , level3s] = level2
          if (normalizeVietnamese(l2Name).includes(normalizedQuery)) {
            results.push({ 
              id: l2Id, 
              level1_id: l1Id,
              level2_id: l2Id,
              name: l2Name, 
              type: l2Type, 
              level: "level2" 
            })
          }
 
          if (Array.isArray(level3s)) {
            level3s.forEach((level3) => {
              const [l3Id, l3Name, l3Type] = level3
              if (normalizeVietnamese(l3Name).includes(normalizedQuery)) {
                results.push({ 
                  id: l3Id, 
                  level1_id: l1Id,
                  level2_id: l2Id,
                  name: l3Name, 
                  type: l3Type, 
                  level: "level3" 
                })
              }
            })
          }
        })
      }
    })
    return results.slice(0, 10) //  limit
  }

  // Logic tìm kiếm tổng hợp (Merge logic File 1 & 2)
  const debouncedSearch = debounce(async (value) => {
    if (!value.trim()) {
      setSuggestions([])
      return
    }

    setLoading(true)
    try {
      // 1. Tìm trong GIS nội bộ
      const internalResults = parseQueryForBoundaries(value)

      // 2. Tìm qua Nominatim API (Logic File 1)
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        value
      )}&format=json&countrycodes=vn&limit=5&addressdetails=1`
      const response = await fetchWithRetry(url)
      const externalData = await response.json()

      const formattedExternal = externalData.map((item) => ({
        id: item.place_id,
        name: item.display_name,
        type: "Địa chỉ",
        level: "external",
        lat: item.lat,
        lon: item.lon,
      }))

      setSuggestions([...internalResults, ...formattedExternal])
    } catch (err) {
      console.error("Search error:", err)
    } finally {
      setLoading(false)
    }
  }, 700)

  const handleInputChange = (value) => {
    setQuery(value)
    setError(null)
    debouncedSearch(value)
  }

  const handleCommit = () => {
    if (!query.trim()) {
      setError("Vui lòng nhập từ khóa tìm kiếm")
      return
    }
    onSearchCommit(query)
    setSuggestions([])
  }

  const handleSuggestionClick = (sug) => {
    setQuery(sug.name)
    setSuggestions([])
    if (sug.level === "external") {
      onSearchCommit(sug.name)
    } else if (onBoundaryAdd) {
      onBoundaryAdd(sug) // Sử dụng logic add ranh giới của file 1
    }
  }

  // Helpers cho giao diện (File 2)
  const getLevelIcon = (level) => {
    switch (level) {
      case "level1": return <FaCity className="text-blue-500" />
      case "level2": return <FaBuilding className="text-green-500" />
      case "level3": return <FaHome className="text-orange-500" />
      default: return <FaMapMarkerAlt className="text-gray-400" />
    }
  }

  return (
    <div className="absolute z-50 w-full max-w-md p-4 transform -translate-x-1/2 bg-white shadow-2xl top-4 left-1/2 md:p-5 rounded-2xl backdrop-blur-sm bg-opacity-95 animate-slideInTop">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="flex items-center justify-center w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600">
            <FaSearch className="text-lg text-white" />
          </div>
          <h3 className="text-lg font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600">
            Tìm kiếm
          </h3>
        </div>
        <button onClick={onClose} className="p-2 transition-colors rounded-full hover:bg-red-50 text-gray-400 hover:text-red-500">
          <FaTimes />
        </button>
      </div>

      {/* Input Group */}
      <div className="flex gap-2 mb-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={query}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCommit()}
            placeholder="Nhập địa chỉ, ranh giới..."
            className="w-full py-3 pl-4 pr-10 border-2 border-gray-200 rounded-xl focus:border-blue-500 focus:outline-none transition-all"
          />
          <FaSearch 
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 cursor-pointer hover:text-blue-500"
            onClick={handleCommit}
          />
        </div>

        {onToggleClickMode && (
          <button
            onClick={onToggleClickMode}
            className={`w-12 h-12 flex items-center justify-center border-2 rounded-xl transition-all ${
              isClickModeActive 
              ? "bg-blue-50 border-blue-500 text-blue-600 shadow-inner" 
              : "bg-white border-gray-200 text-gray-400 hover:border-blue-300"
            }`}
            title="Chọn điểm trên bản đồ"
          >
            <FaMapMarkerAlt />
          </button>
        )}
      </div>

      {/* Results / Error / Loading States */}
      {error && <div className="p-3 mb-2 text-sm text-red-600 bg-red-50 rounded-lg">⚠️ {error}</div>}

      <div className="max-h-60 overflow-y-auto mt-2 space-y-1">
        {loading && (
          <div className="flex items-center justify-center p-4 text-blue-600">
            <FaSpinner className="animate-spin mr-2" />
            <span className="text-sm font-medium">Đang tìm kiếm...</span>
          </div>
        )}

        {suggestions.map((sug, idx) => (
          <div
            key={idx}
            onClick={() => handleSuggestionClick(sug)}
            className="flex items-center gap-3 p-3 transition-all rounded-xl cursor-pointer hover:bg-blue-50 group border border-transparent hover:border-blue-100"
          >
            <div className="p-2 bg-gray-50 rounded-lg group-hover:bg-white transition-colors">
              {getLevelIcon(sug.level)}
            </div>
            <div className="flex-1 overflow-hidden">
              <div className="text-sm font-semibold text-gray-800 truncate">{sug.name}</div>
              <div className="text-xs text-gray-500 uppercase tracking-wider">{sug.type}</div>
            </div>
          </div>
        ))}

        {query && !loading && suggestions.length === 0 && (
          <div className="text-center p-6 text-gray-400">
             <FaSearch className="mx-auto mb-2 opacity-20 text-3xl" />
             <p className="text-sm">Không tìm thấy kết quả</p>
          </div>
        )}
      </div>
    </div>
  )
}

export default SearchPanel