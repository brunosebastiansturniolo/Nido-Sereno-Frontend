export interface AdminStatistics {
  totalComplexes: number;
  totalDepartments: number;
  totalReservations: number;
  totalStays: number;
  totalTenants: number;
  reservationsPending: number;
  reservationsConfirmed: number;
  reservationsCompleted: number;
  reservationsCancelled: number;
  reservationsLost: number;
  staysPending: number;
  staysActive: number;
  staysCompleted: number;
  staysLost: number;
  averageClassificationScore: number;
  totalClassifications: number;
  occupiedDepartments: number;
  freeDepartments: number;
  occupancyRate: number;
}

export interface ComplexStatistics {
  complexId: number;
  complexName: string;
  complexLocation: string;
  totalDepartments: number;
  occupiedDepartments: number;
  freeDepartments: number;
  occupancyRate: number;
  totalReservations: number;
  totalStays: number;
  averageClassificationScore: number;
  totalClassifications: number;
}
