import React from 'react';
import { alertsAPI } from '../../api';
import useFetch from '../../hooks/useFetch';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import RiskBadge from '../../components/common/RiskBadge';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import { FiCheckCircle, FiXCircle } from 'react-icons/fi';

const AlertsPage = () => {
  const { data: alerts, loading, refetch } = useFetch(() => alertsAPI.getAll({ limit: 100 }));

  const markAllRead = async () => {
    await alertsAPI.markAllRead();
    toast.success('All marked as read');
    refetch();
  };

  const dismiss = async (id) => {
    await alertsAPI.dismiss(id);
    refetch();
  };

  const markRead = async (id) => {
    await alertsAPI.markRead(id);
    refetch();
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Alerts & Notifications</h1>
        {alerts && alerts.some((a) => !a.isRead) && (
          <button onClick={markAllRead} className="btn-secondary text-sm">
            <FiCheckCircle /> Mark all read
          </button>
        )}
      </div>

      {!alerts || alerts.length === 0 ? (
        <div className="card text-center py-12">
          <FiCheckCircle className="w-12 h-12 text-green-500 mx-auto mb-3" />
          <p className="text-gray-600 font-medium">No alerts</p>
          <p className="text-gray-400 text-sm">Everything looks good!</p>
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className={`card flex items-start gap-4 transition-opacity ${alert.isRead ? 'opacity-70' : ''}`}
            >
              <div className={`w-2 h-2 rounded-full mt-2 flex-shrink-0 ${
                alert.priority === 'CRITICAL' ? 'bg-red-500' :
                alert.priority === 'HIGH' ? 'bg-orange-500' :
                alert.priority === 'MEDIUM' ? 'bg-yellow-500' : 'bg-blue-500'
              }`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <p className={`text-sm font-semibold text-gray-900 ${!alert.isRead ? 'font-bold' : ''}`}>{alert.title}</p>
                  <RiskBadge level={alert.priority} />
                </div>
                <p className="text-sm text-gray-600">{alert.message}</p>
                <div className="flex items-center gap-3 mt-2 text-xs text-gray-400">
                  <span>{format(new Date(alert.createdAt), 'MMM d, yyyy HH:mm')}</span>
                  {alert.medicine && <span>· {alert.medicine.name}</span>}
                  {alert.pharmacy && <span>· {alert.pharmacy.name}</span>}
                </div>
              </div>
              <div className="flex gap-1 flex-shrink-0">
                {!alert.isRead && (
                  <button onClick={() => markRead(alert.id)} className="p-1.5 rounded-lg text-gray-400 hover:text-green-600 hover:bg-green-50" title="Mark read">
                    <FiCheckCircle className="w-4 h-4" />
                  </button>
                )}
                <button onClick={() => dismiss(alert.id)} className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50" title="Dismiss">
                  <FiXCircle className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AlertsPage;
