import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import { FaLock, FaArrowLeft } from "react-icons/fa";

const AccessDenied = ({ title, message }) => {
  return (
    <div className="min-h-[calc(100vh-64px)] bg-gradient-to-br from-slate-50 via-white to-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-2xl">
        <div className="relative overflow-hidden bg-white rounded-2xl shadow-xl border border-gray-200">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-red-500 via-rose-500 to-orange-500" />

          <div className="p-8 sm:p-10">
            <div className="flex flex-col sm:flex-row sm:items-start gap-6">
              <div className="flex-shrink-0">
                <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center">
                  <FaLock className="w-7 h-7 text-red-600" />
                </div>
              </div>

              <div className="flex-1">
                <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">
                  {title || "Access denied"}
                </h2>
                <p className="text-gray-600 mt-3">
                  {message ||
                    "You don't have permission to view this page. Please contact your administrator."}
                </p>

                <div className="mt-8">
                  <button
                    type="button"
                    onClick={() => window.history.back()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                  >
                    <FaArrowLeft />
                    Go back
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const readStoredPermissions = () => {
  const add = (target, value) => {
    if (!value) return;
    if (Array.isArray(value)) {
      value.forEach((v) => add(target, v));
      return;
    }
    if (typeof value === "string") {
      if (value.trim()) target.add(value.trim());
      return;
    }
    if (typeof value === "object") {
      // handle shapes like { permissionName }, { name }
      add(target, value.permissionName);
      add(target, value.name);
    }
  };

  const perms = new Set();

  // try localStorage.userPermissions first
  try {
    const raw = localStorage.getItem("userPermissions");
    if (raw) {
      const parsed = JSON.parse(raw);
      add(perms, parsed);
    }
  } catch {
    // ignore
  }

  // try encrypted user blob from AuthContext
  try {
    const rawUser = localStorage.getItem("user");
    if (rawUser) {
      // Note: in this app, "user" may be stored as an encrypted string.
      // We intentionally DON'T decrypt here (to avoid duplicating CryptoJS key logic).
      // If it's JSON, parse it; otherwise ignore and let the backend (403) be the source of truth.
      if (rawUser.trim().startsWith("{")) {
        const parsedUser = JSON.parse(rawUser);
        add(perms, parsedUser.permissions);
        add(perms, parsedUser.userPermissions);
        add(perms, parsedUser.Permissions);
        if (Array.isArray(parsedUser.roles)) {
          parsedUser.roles.forEach((r) => add(perms, r?.permissions));
        }
      }
    }
  } catch {
    // ignore
  }

  return Array.from(perms);
};

const hasAnyPermission = (userPermissions, requiredPermissions) => {
  if (!Array.isArray(userPermissions) || userPermissions.length === 0)
    return false;
  const set = new Set(userPermissions);
  return requiredPermissions.some((p) => set.has(p));
};

const canDeterminePermissions = () => {
  // If we have userPermissions stored, we can safely decide locally.
  // If not, we should NOT block access locally (because permissions may only exist in encrypted user blob).
  try {
    const raw = localStorage.getItem("userPermissions");
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0;
  } catch {
    return false;
  }
};

// ========== LOCAL STORAGE HELPER FUNCTIONS ==========
const saveBrokerStatusToStorage = (brokerId, status, approvalStatus = '') => {
  try {
    const storedStatuses = JSON.parse(localStorage.getItem('brokerStatuses') || '{}');
    storedStatuses[brokerId] = {
      status,
      approvalStatus,
      timestamp: new Date().toISOString()
    };
    localStorage.setItem('brokerStatuses', JSON.stringify(storedStatuses));
  } catch (error) {
    console.error('Error saving broker status:', error);
  }
};

const getBrokerStatusFromStorage = (brokerId) => {
  try {
    const storedStatuses = JSON.parse(localStorage.getItem('brokerStatuses') || '{}');
    return storedStatuses[brokerId]?.status || null;
  } catch (error) {
    console.error('Error getting broker status:', error);
    return null;
  }
};

const getBrokerApprovalStatusFromStorage = (brokerId) => {
  try {
    const storedStatuses = JSON.parse(localStorage.getItem('brokerStatuses') || '{}');
    return storedStatuses[brokerId]?.approvalStatus || null;
  } catch (error) {
    console.error('Error getting broker approval status:', error);
    return null;
  }
};

const clearStoredBrokerStatuses = () => {
  localStorage.removeItem('brokerStatuses');
};

// ========== END LOCAL STORAGE FUNCTIONS ==========

const ManageAgentsBrokers = () => {
  const navigate = useNavigate();
  const [agentsBrokers, setAgentsBrokers] = useState([]);
  const [filteredAgentsBrokers, setFilteredAgentsBrokers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hasAccess, setHasAccess] = useState(true);
  const [accessError, setAccessError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  
  // Add a state for success messages
  const [successMessage, setSuccessMessage] = useState("");

  // Format date for display
  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    try {
      const options = { day: "2-digit", month: "short", year: "numeric" };
      return new Date(dateString).toLocaleDateString("en-US", options);
    } catch {
      return "Invalid Date";
    }
  };

  // Show success message temporarily
  const showSuccess = (message) => {
    setSuccessMessage(message);
    setTimeout(() => setSuccessMessage(""), 3000);
  };

  // Handle approve broker
  const handleApproveBroker = async (broker) => {
    try {
      const token = localStorage.getItem("token");
      if (!token) throw new Error("No authentication token found.");

      const requestBody = {
        userId: String(broker.brokerId),
        userType: "Broker",
        approvalNotes: "Broker approved via admin panel"
      };

      console.log("Approving broker:", { brokerId: broker.brokerId, requestBody });

      // Optimistic update
      const updateState = (prev) => prev.map(b => 
        b.brokerId === broker.brokerId
          ? { 
              ...b, 
              tag: "Active",
              status: "Active",
              approvalStatus: "Approved",
              approvedDate: new Date().toISOString()
            }
          : b
      );
      
      setAgentsBrokers(updateState);
      setFilteredAgentsBrokers(updateState);

      // Save to localStorage
      saveBrokerStatusToStorage(broker.brokerId, "Active", "Approved");

      const response = await fetch(
        'https://gibsbrokersapi.newgibsonline.com/api/Auth/approvals/approve',
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(requestBody),
        }
      );

      if (!response.ok) {
        // Revert on error
        const revertState = (prev) => prev.map(b => 
          b.brokerId === broker.brokerId ? broker : b
        );
        
        setAgentsBrokers(revertState);
        setFilteredAgentsBrokers(revertState);
        
        // Clear localStorage on error
        clearStoredBrokerStatuses();
        
        const errorText = await response.text();
        console.error("Approve error:", { status: response.status, errorText });
        throw new Error(`Failed to approve broker: ${errorText}`);
      }

      const result = await response.json();
      console.log("Approve successful:", result);
      
      showSuccess("Broker approved successfully");

    } catch (err) {
      console.error("Error approving broker:", err);
      alert(err.message || "Failed to approve broker. Please try again.");
    }
  };

  // Handle reject broker
  const handleRejectBroker = async (broker) => {
    try {
      const token = localStorage.getItem("token");
      if (!token) throw new Error("No authentication token found.");

      const requestBody = {
        userId: String(broker.brokerId),
        userType: "Broker",
        rejectionReason: "Broker rejected via admin panel"
      };

      console.log("Rejecting broker:", { brokerId: broker.brokerId, requestBody });

      // Optimistic update
      const updateState = (prev) => prev.map(b => 
        b.brokerId === broker.brokerId
          ? { 
              ...b, 
              tag: "Inactive",
              status: "Inactive",
              approvalStatus: "Rejected",
              approvedDate: new Date().toISOString()
            }
          : b
      );
      
      setAgentsBrokers(updateState);
      setFilteredAgentsBrokers(updateState);

      // Save to localStorage
      saveBrokerStatusToStorage(broker.brokerId, "Inactive", "Rejected");

      const response = await fetch(
        'https://gibsbrokersapi.newgibsonline.com/api/Auth/approvals/reject',
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(requestBody),
        }
      );

      if (!response.ok) {
        // Revert on error
        const revertState = (prev) => prev.map(b => 
          b.brokerId === broker.brokerId ? broker : b
        );
        
        setAgentsBrokers(revertState);
        setFilteredAgentsBrokers(revertState);
        
        // Clear localStorage on error
        clearStoredBrokerStatuses();
        
        const errorText = await response.text();
        console.error("Reject error:", { status: response.status, errorText });
        throw new Error(`Failed to reject broker: ${errorText}`);
      }

      const result = await response.json();
      console.log("Reject successful:", result);
      
      showSuccess("Broker rejected successfully");

    } catch (err) {
      console.error("Error rejecting broker:", err);
      alert(err.message || "Failed to reject broker. Please try again.");
    }
  };

  // Handle broker status toggle (approve/reject)
  const handleStatusToggle = async (brokerId, currentStatus) => {
    const broker = agentsBrokers.find(b => b.brokerId === brokerId);
    if (!broker) {
      alert("Broker not found");
      return;
    }

    const isCurrentlyActive = currentStatus?.toLowerCase() === 'active';
    const action = isCurrentlyActive ? 'reject' : 'approve';
    
    // Confirmation dialog
    const confirmMessage = isCurrentlyActive 
      ? `Are you sure you want to deactivate broker ${broker.brokerName || broker.brokerId}? This will mark them as rejected.`
      : `Are you sure you want to activate broker ${broker.brokerName || broker.brokerId}? This will mark them as approved.`;
      
    if (!window.confirm(confirmMessage)) {
      return;
    }

    try {
      if (action === 'approve') {
        await handleApproveBroker(broker);
      } else {
        await handleRejectBroker(broker);
      }
    } catch (err) {
      console.error(`Error ${action}ing broker:`, err);
      // Error is already handled in the individual functions
    }
  };

  // Transform broker data with localStorage status
  const transformBrokerData = (broker) => {
    const brokerId = broker.brokerId;
    
    // Get stored status from localStorage first
    const storedStatus = getBrokerStatusFromStorage(brokerId);
    const storedApprovalStatus = getBrokerApprovalStatusFromStorage(brokerId);
    
    // Determine the final status
    let finalStatus = "Active"; // Default
    
    // Priority: localStorage > API approvalStatus > API tag > default
    if (storedStatus) {
      finalStatus = storedStatus;
    } else if (broker.approvalStatus) {
      // Map approvalStatus from API to frontend status
      finalStatus = broker.approvalStatus === "Rejected" ? "Inactive" : 
                    broker.approvalStatus === "Approved" ? "Active" : 
                    broker.approvalStatus === "Pending" ? "Pending" : 
                    "Active";
    } else if (broker.tag) {
      finalStatus = broker.tag;
    } else if (broker.status) {
      finalStatus = broker.status;
    }

    return {
      ...broker,
      tag: finalStatus,
      status: finalStatus,
      approvalStatus: storedApprovalStatus || broker.approvalStatus || "",
    };
  };

  // Fetch agents/brokers from API
  useEffect(() => {
    const fetchAgentsBrokers = async () => {
      try {
        setLoading(true);
        setError(null);

        // Check local permissions first *only if* we can reliably read them.
        // (In this app, permissions may be stored only inside an encrypted user blob.)
        const requiredPermissions = ["SuperAgent.View", "Broker.View"];
        const storedPermissions = readStoredPermissions();
        if (canDeterminePermissions()) {
          const hasPermission = hasAnyPermission(
            storedPermissions,
            requiredPermissions
          );
          if (!hasPermission) {
            setHasAccess(false);
            setAccessError(
              "You don't have permission to view Super Agents. Please request access from an administrator."
            );
            return;
          }
        }

        setHasAccess(true);
        setAccessError("");

        const token = localStorage.getItem("token");

        const response = await axios.get(
          `https://gibsbrokersapi.newgibsonline.com/api/Auth/brokers`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        console.log("API Response:", response.data);

        // Extract data from response and transform with localStorage status
        const brokersData = response.data.data || response.data || [];
        const transformedBrokers = brokersData.map(transformBrokerData);
        
        setAgentsBrokers(transformedBrokers);
        setFilteredAgentsBrokers(transformedBrokers);
      } catch (err) {
        console.error("Fetch error:", err);
        console.error("Error response:", err.response);

        if (err?.response?.status === 403) {
          setHasAccess(false);
          setAccessError(
            "Access Denied. You don't have permission to view Super Agents."
          );
          return;
        }

        setError(
          err.response?.data?.message ||
            err.message ||
            "Failed to fetch agents/brokers"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchAgentsBrokers();
  }, []);

  // Handle search and filter
  const handleSearch = useCallback(() => {
    let filtered = [...agentsBrokers];

    // Apply search term filter
    if (searchTerm.trim()) {
      const searchLower = searchTerm.toLowerCase();
      filtered = filtered.filter((broker) => {
        return (
          broker.brokerId?.toLowerCase().includes(searchLower) ||
          broker.brokerName?.toLowerCase().includes(searchLower) ||
          broker.email?.toLowerCase().includes(searchLower) ||
          broker.mobilePhone?.toLowerCase().includes(searchLower)
        );
      });
    }

    // Apply status filter
    if (statusFilter !== "all") {
      filtered = filtered.filter((broker) => {
        const status = broker.tag?.toLowerCase() || "active";
        return status === statusFilter.toLowerCase();
      });
    }

    // Apply date range filter
    if (startDate || endDate) {
      const normalizeDate = (value) => {
        const dateObject = new Date(value);
        if (Number.isNaN(dateObject.getTime())) {
          return null;
        }
        return new Date(
          dateObject.getFullYear(),
          dateObject.getMonth(),
          dateObject.getDate()
        );
      };

      const start = startDate ? normalizeDate(startDate) : null;
      const end = endDate ? normalizeDate(endDate) : null;

      filtered = filtered.filter((broker) => {
        const rawDate = broker.submitDate;
        if (!rawDate) {
          return false;
        }

        const normalizedDate = normalizeDate(rawDate);
        if (!normalizedDate) {
          return false;
        }

        if (start && end) {
          return normalizedDate >= start && normalizedDate <= end;
        }
        if (start) {
          return normalizedDate >= start;
        }
        if (end) {
          return normalizedDate <= end;
        }
        return true;
      });
    }

    setFilteredAgentsBrokers(filtered);
  }, [agentsBrokers, searchTerm, statusFilter, startDate, endDate]);

  // Auto-apply filters when dependencies change
  useEffect(() => {
    handleSearch();
  }, [handleSearch]);

  // Clear all filters
  const handleClearFilters = () => {
    setSearchTerm("");
    setStatusFilter("all");
    setStartDate("");
    setEndDate("");
    setFilteredAgentsBrokers(agentsBrokers);
  };

  const toggleFilters = () => {
    setShowFilters((prev) => !prev);
  };

  const activeFilterCount = [
    searchTerm.trim(),
    statusFilter !== "all" ? statusFilter : "",
    startDate,
    endDate,
  ].filter(Boolean).length;

  // Pagination calculations
  const totalPages = Math.ceil(filteredAgentsBrokers.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedBrokers = filteredAgentsBrokers.slice(startIndex, endIndex);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, startDate, endDate]);

  // Pagination handlers
  const goToPage = (page) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  const nextPage = () => {
    if (currentPage < totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const prevPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  // Get status badge color
  const getStatusBadge = (tag) => {
    const status = tag?.toLowerCase() || "active";

    switch (status) {
      case "active":
      case "approved":
        return "bg-green-100 text-green-800 border-green-200";
      case "inactive":
      case "suspended":
      case "rejected":
        return "bg-red-100 text-red-800 border-red-200";
      case "pending":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      default:
        return "bg-green-100 text-green-800 border-green-200";
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          <p className="mt-4 text-gray-600">Loading agents/brokers...</p>
        </div>
      </div>
    );
  }

  if (hasAccess === false) {
    return <AccessDenied title="Manage Super Agents" message={accessError} />;
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-lg p-6">
          <div className="flex items-center">
            <svg
              className="h-6 w-6 text-red-600 mr-3"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <div>
              <h3 className="text-red-800 font-medium">Error</h3>
              <p className="text-red-700 text-sm">{error}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6">
      {/* Success Message */}
      {successMessage && (
        <div className="mb-4 bg-green-50 border border-green-200 rounded-lg p-4">
          <div className="flex items-center">
            <svg
              className="h-6 w-6 text-green-600 mr-3"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <div>
              <h3 className="text-green-800 font-medium">Success</h3>
              <p className="text-green-700 text-sm">{successMessage}</p>
            </div>
          </div>
        </div>
      )}

      <div className="mb-6 flex flex-col gap-4 sm:gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-2">
            Manage Super Agents
          </h1>
          <p className="text-gray-600 text-sm sm:text-base">
            View and manage all registered super agents across all companies
          </p>
        </div>
        <button
          onClick={() => navigate("/admin/users/agents-brokers/add")}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold shadow-sm hover:bg-blue-700 transition-colors"
        >
          <span className="text-lg leading-none">＋</span>
          Add Super Agent
        </button>
      </div>

      {/* Filter Section */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 mb-6">
        <div className="p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4">
            <button
              onClick={toggleFilters}
              className="inline-flex items-center px-4 py-2 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-lg hover:from-blue-700 hover:to-blue-800 transition-all duration-200 shadow-md hover:shadow-lg text-sm font-medium"
            >
              <svg
                className="w-4 h-4 mr-2"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"
                />
              </svg>
              {showFilters ? "Hide Filters" : "Show Filters"}
              {activeFilterCount > 0 && (
                <span className="ml-2 bg-white text-blue-600 rounded-full px-2 py-0.5 text-xs font-semibold">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {activeFilterCount > 0 && (
              <button
                onClick={handleClearFilters}
                className="text-sm text-gray-600 hover:text-gray-800 underline"
              >
                Clear all filters
              </button>
            )}
          </div>

          {showFilters && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-gray-200">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Search
                </label>
                <input
                  type="text"
                  placeholder="Search by name, ID, email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Status
                </label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-white"
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="pending">Pending</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  End Date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 transition-all duration-300 hover:shadow-lg hover:-translate-y-1">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">Total Brokers</p>
              <p className="text-2xl font-bold text-gray-900">
                {agentsBrokers.length}
              </p>
            </div>
            <div className="p-3 bg-blue-100 rounded-lg">
              <svg
                className="w-6 h-6 text-blue-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 transition-all duration-300 hover:shadow-lg hover:-translate-y-1">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">Filtered Results</p>
              <p className="text-2xl font-bold text-gray-900">
                {filteredAgentsBrokers.length}
              </p>
            </div>
            <div className="p-3 bg-green-100 rounded-lg">
              <svg
                className="w-6 h-6 text-green-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        {/* Desktop Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gradient-to-r from-gray-50 to-gray-100">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Broker ID
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Name
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Email
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Phone
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Company
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Registration Date
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {paginatedBrokers.map((broker, index) => (
                <tr
                  key={broker.brokerId || index}
                  className="hover:bg-gray-50 transition-colors"
                >
                  <td className="px-4 py-4 whitespace-nowrap text-sm font-medium">
                    <Link
                      to={`/admin/users/agents-brokers/${broker.brokerId}`}
                      className="text-blue-600 hover:text-blue-800 hover:underline transition-colors"
                    >
                      {broker.brokerId || "N/A"}
                    </Link>
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                    {broker.brokerName || "N/A"}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-600">
                    {broker.email || "N/A"}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-600">
                    {broker.mobilePhone || "N/A"}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-600">
                    {broker.insCompanyId || "N/A"}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-600">
                    {formatDate(broker.submitDate)}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleStatusToggle(broker.brokerId, broker.tag)}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                          (broker.tag?.toLowerCase() || "active") === "active"
                            ? "bg-green-500 hover:bg-green-600"
                            : "bg-red-500 hover:bg-red-600"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            (broker.tag?.toLowerCase() || "active") === "active"
                              ? "translate-x-6"
                              : "translate-x-1"
                          }`}
                        />
                      </button>
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        broker.tag?.toLowerCase() === 'active' 
                          ? 'bg-green-100 text-green-800'
                          : broker.tag?.toLowerCase() === 'pending'
                          ? 'bg-yellow-100 text-yellow-800'
                          : 'bg-red-100 text-red-800'
                      }`}>
                        {broker.tag || "Active"}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm">
                    <Link
                      to={`/admin/users/agents-brokers/${broker.brokerId}`}
                      className="text-blue-600 hover:text-blue-800 font-medium transition-colors"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="lg:hidden">
          {paginatedBrokers.map((broker, index) => (
            <div
              key={broker.brokerId || index}
              className="border-b border-gray-200 p-4 hover:bg-gray-50 transition-colors"
            >
              <div className="flex items-start justify-between mb-3">
                <div>
                  <Link
                    to={`/admin/users/agents-brokers/${broker.brokerId}`}
                    className="font-medium text-blue-600 hover:text-blue-800 hover:underline text-sm transition-colors"
                  >
                    {broker.brokerId || "N/A"}
                  </Link>
                  <p className="text-gray-900 font-semibold mt-1">
                    {broker.brokerName || "N/A"}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <button
                    onClick={() => handleStatusToggle(broker.brokerId, broker.tag)}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      (broker.tag?.toLowerCase() || "active") === "active"
                        ? "bg-green-500 hover:bg-green-600"
                        : "bg-red-500 hover:bg-red-600"
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                        (broker.tag?.toLowerCase() || "active") === "active"
                          ? "translate-x-5"
                          : "translate-x-1"
                      }`}
                    />
                  </button>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    broker.tag?.toLowerCase() === 'active' 
                      ? 'bg-green-100 text-green-800'
                      : broker.tag?.toLowerCase() === 'pending'
                      ? 'bg-yellow-100 text-yellow-800'
                      : 'bg-red-100 text-red-800'
                  }`}>
                    {broker.tag || "Active"}
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Email:</span>
                  <span className="text-gray-900">{broker.email || "N/A"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Phone:</span>
                  <span className="text-gray-900">
                    {broker.mobilePhone || "N/A"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Company:</span>
                  <span className="text-gray-900">
                    {broker.insCompanyId || "N/A"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Registered:</span>
                  <span className="text-gray-900">
                    {formatDate(broker.submitDate)}
                  </span>
                </div>
              </div>

              <div className="mt-3 pt-3 border-t border-gray-100">
                <Link
                  to={`/admin/users/agents-brokers/${broker.brokerId}`}
                  className="text-blue-600 hover:text-blue-800 text-sm font-medium transition-colors"
                >
                  View Details
                </Link>
              </div>
            </div>
          ))}
        </div>

        {/* Pagination Controls */}
        {filteredAgentsBrokers.length > 0 && (
          <div className="px-4 sm:px-6 py-4 border-t border-gray-200 bg-white">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              {/* Results info */}
              <div className="text-sm text-gray-700">
                Showing <span className="font-medium">{startIndex + 1}</span> to{" "}
                <span className="font-medium">
                  {Math.min(endIndex, filteredAgentsBrokers.length)}
                </span>{" "}
                of{" "}
                <span className="font-medium">
                  {filteredAgentsBrokers.length}
                </span>{" "}
                results
              </div>

              {/* Pagination controls */}
              <div className="flex items-center gap-2">
                {/* Items per page selector */}
                <div className="flex items-center gap-2">
                  <label className="text-sm text-gray-700">Per page:</label>
                  <select
                    value={itemsPerPage}
                    onChange={(e) => {
                      setItemsPerPage(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="border border-gray-300 rounded-md px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                </div>

                {/* Page navigation */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={prevPage}
                    disabled={currentPage === 1}
                    className="px-3 py-1 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Previous
                  </button>

                  {/* Page numbers */}
                  <div className="hidden sm:flex items-center gap-1">
                    {[...Array(totalPages)].map((_, index) => {
                      const pageNumber = index + 1;
                      const showPage =
                        pageNumber === 1 ||
                        pageNumber === totalPages ||
                        (pageNumber >= currentPage - 1 &&
                          pageNumber <= currentPage + 1);

                      const showEllipsis =
                        (pageNumber === 2 && currentPage > 3) ||
                        (pageNumber === totalPages - 1 &&
                          currentPage < totalPages - 2);

                      if (showEllipsis) {
                        return (
                          <span
                            key={pageNumber}
                            className="px-2 py-1 text-gray-500"
                          >
                            ...
                          </span>
                        );
                      }

                      if (!showPage) return null;

                      return (
                        <button
                          key={pageNumber}
                          onClick={() => goToPage(pageNumber)}
                          className={`px-3 py-1 border rounded-md text-sm font-medium transition-colors ${
                            currentPage === pageNumber
                              ? "bg-blue-600 text-white border-blue-600"
                              : "border-gray-300 text-gray-700 hover:bg-gray-50"
                          }`}
                        >
                          {pageNumber}
                        </button>
                      );
                    })}
                  </div>

                  {/* Mobile page indicator */}
                  <div className="sm:hidden px-3 py-1 text-sm text-gray-700">
                    Page {currentPage} of {totalPages}
                  </div>

                  <button
                    onClick={nextPage}
                    disabled={currentPage === totalPages}
                    className="px-3 py-1 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Empty State */}
        {filteredAgentsBrokers.length === 0 && !loading && (
          <div className="text-center py-12">
            <svg
              className="mx-auto h-12 w-12 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
              />
            </svg>
            <h3 className="mt-2 text-sm font-medium text-gray-900">
              No agents/brokers found
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              {searchTerm || statusFilter !== "all"
                ? "Try adjusting your search or filter criteria"
                : "No agents or brokers are currently registered"}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ManageAgentsBrokers;